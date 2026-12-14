// A scripted holder wallet.
//
// It stands in for a real mobile wallet in the automated suite, and it exists
// for three reasons a real wallet cannot serve:
//
//  1. It can be wrong on purpose — sign with the wrong key, quote the wrong
//     nonce, tamper with a disclosure. Those are the tests that prove
//     verification is real rather than decorative.
//  2. It makes the presentation inspectable. /vp/status returns only
//     DCQL-matched claims, so "the verifier learned nothing else" can ONLY be
//     proven against the raw presentation, which means holding it here.
//  3. It runs in CI, on any machine, with no device in the loop.
//
// It speaks the same protocol as Paradym: OpenID4VCI pre-authorised code with an
// ES256 proof-of-possession, then OpenID4VP direct_post with an SD-JWT+KB
// presentation.

import * as jose from 'jose';

const ES256 = 'ES256';

/** Creates a fresh holder key pair — the wallet's device-bound key. */
/**
 * A holder key.
 *
 * `alg` is a parameter so the approved-algorithm policy can be tested with a
 * presentation that is CRYPTOGRAPHICALLY VALID and still refused. That is the
 * only interesting negative case: a broken signature is rejected by upstream
 * long before any policy runs, and proves nothing about the policy.
 *
 * The algorithm has to travel with the key, because it decides the curve — an
 * ES256 key cannot produce an ES384 signature — and because proof of possession
 * at issuance and key binding at presentation must both use it, or `cnf` will
 * not match.
 *
 * @param {{alg?: string}} [options]
 */
export async function createHolder({ alg = ES256 } = {}) {
  const { publicKey, privateKey } = await jose.generateKeyPair(alg, { extractable: true });
  const publicJwk = await jose.exportJWK(publicKey);
  publicJwk.alg = alg;
  return { publicKey, privateKey, publicJwk, alg };
}

async function http(url, init) {
  const res = await fetch(url, init);
  const text = await res.text();
  let body;
  try {
    body = text ? JSON.parse(text) : undefined;
  } catch {
    body = text;
  }
  return { status: res.status, body, text };
}

async function expectOk(label, promise) {
  const res = await promise;
  if (res.status >= 400) {
    throw new Error(`${label} -> ${res.status}: ${typeof res.body === 'string' ? res.body.slice(0, 200) : JSON.stringify(res.body).slice(0, 200)}`);
  }
  return res.body;
}

const PREAUTH_GRANT = 'urn:ietf:params:oauth:grant-type:pre-authorized_code';

/**
 * Collects a credential from an offer, exactly as a wallet would: dereference
 * the offer, redeem the pre-authorised code, prove possession of the holder key,
 * receive the credential.
 *
 * @param {{base: string, offer: {credentialOfferUri?: string, credential_offer_uri?: string}, holder: object}} args
 * @returns {Promise<{credential: string, format: string, accessToken: string, preAuthorizedCode: string}>}
 */
export async function collectCredential({ base, offer, holder }) {
  const offerUri = offer.credentialOfferUri || offer.credential_offer_uri;
  const offerObject = await expectOk('dereference offer', http(offerUri));
  const code = offerObject?.grants?.[PREAUTH_GRANT]?.['pre-authorized_code'];
  if (!code) throw new Error(`offer carries no pre-authorised code: ${JSON.stringify(offerObject)}`);

  const token = await redeemCode({ base, code });
  const credential = await requestCredential({ base, token, holder });
  return { ...credential, accessToken: token.access_token, preAuthorizedCode: code };
}

/** @returns {Promise<{access_token: string, c_nonce: string}>} */
export async function redeemCode({ base, code }) {
  return expectOk(
    'token',
    http(`${base}/oid4vc/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: PREAUTH_GRANT, 'pre-authorized_code': code }).toString(),
    }),
  );
}

/** Attempts to redeem a code without asserting success — for the reuse test. */
export async function tryRedeemCode({ base, code }) {
  return http(`${base}/oid4vc/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: PREAUTH_GRANT, 'pre-authorized_code': code }).toString(),
  });
}

/**
 * Proof of possession of the holder key, bound to the issuer (aud) and to a
 * single-use c_nonce. This is what makes the issued credential holder-bound:
 * oid4vc-service copies the key out of this proof into the credential's `cnf`.
 */
export async function proofOfPossession({ base, holder, nonce }) {
  return new jose.SignJWT({ aud: base, nonce })
    .setProtectedHeader({ alg: holder.alg || ES256, typ: 'openid4vci-proof+jwt', jwk: holder.publicJwk })
    .setIssuedAt()
    .sign(holder.privateKey);
}

/** A single-use c_nonce from the issuer's nonce endpoint. */
export async function freshNonce(base) {
  const body = await expectOk('nonce', http(`${base}/oid4vc/nonce`, { method: 'POST' }));
  if (!body?.c_nonce) throw new Error(`no c_nonce in response: ${JSON.stringify(body).slice(0, 200)}`);
  return body.c_nonce;
}

/**
 * Requests the credential.
 *
 * Two grants arrive here. Redeeming a pre-authorised code returns a c_nonce in
 * the token response and fixes the credential when the offer was made. A token
 * from Keycloak carries neither, so the wallet takes the nonce from the issuer's
 * nonce endpoint and names the configuration it wants — which is exactly what
 * `extra` and the c_nonce fallback below are for.
 */
export async function requestCredential({ base, token, holder, extra }) {
  const nonce = token.c_nonce || (await freshNonce(base));
  const proof = await proofOfPossession({ base, holder, nonce });
  const body = await expectOk(
    'credential',
    http(`${base}/oid4vc/credential`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token.access_token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ ...extra, proof: { proof_type: 'jwt', jwt: proof } }),
    }),
  );
  if (!body?.credential) throw new Error(`no credential in response: ${JSON.stringify(body).slice(0, 200)}`);
  return { credential: body.credential, format: body.format };
}

/** Same request, without asserting success — for the refusal cases. */
export async function tryRequestCredential({ base, token, holder, extra }) {
  const nonce = token.c_nonce || (await freshNonce(base));
  const proof = await proofOfPossession({ base, holder, nonce });
  return http(`${base}/oid4vc/credential`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token.access_token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ ...extra, proof: { proof_type: 'jwt', jwt: proof } }),
  });
}

// --- SD-JWT handling ---------------------------------------------------------

/**
 * Splits an SD-JWT VC into its issuer-signed JWS and its disclosures.
 *
 * Wire format: <jws>~<disclosure>~...~<disclosure>~  (trailing tilde, no KB-JWT
 * until the holder presents it).
 */
export function parseSdJwt(sdJwt) {
  const parts = sdJwt.split('~');
  const jws = parts[0];
  const disclosures = parts.slice(1).filter((p) => p.length > 0);
  return {
    jws,
    disclosures: disclosures.map((raw) => {
      const [salt, name, value] = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
      return { raw, salt, name, value };
    }),
    header: jose.decodeProtectedHeader(jws),
    payload: jose.decodeJwt(jws),
  };
}

/** Claim names the credential can disclose. */
export function disclosableClaims(sdJwt) {
  return parseSdJwt(sdJwt).disclosures.map((d) => d.name).sort();
}

/** The same disclosures as a name -> value map, for comparing against the source record. */
export function disclosableValues(sdJwt) {
  return Object.fromEntries(parseSdJwt(sdJwt).disclosures.map((d) => [d.name, d.value]));
}

/**
 * Builds a presentation that reveals ONLY the named claims.
 *
 * This is the selective-disclosure step: withheld disclosures are simply not
 * sent, and the verifier cannot recover them — the signed payload holds only
 * salted digests. The Key Binding JWT proves the presenter controls the key the
 * credential was issued to, and carries the verifier's nonce and audience so the
 * presentation cannot be replayed elsewhere.
 *
 * @param {object} args
 * @param {string} args.credential
 * @param {string[]} args.disclose claim names to reveal
 * @param {string} args.nonce      from the verifier's request
 * @param {string} args.audience   the request's client_id
 * @param {object} args.holder     signing key (pass a DIFFERENT holder to forge)
 * @param {(disclosures: object[]) => object[]} [args.tamperDisclosures]
 * @param {(jws: string) => string} [args.tamperJws]
 */
export async function presentSdJwt({
  credential,
  disclose,
  nonce,
  audience,
  holder,
  tamperDisclosures,
  tamperJws,
  // Overrides the key-binding algorithm independently of the holder key. Only
  // useful for asserting the algorithm policy; the signature must still verify,
  // so it has to match the key's curve.
  holderAlg,
}) {
  const parsed = parseSdJwt(credential);
  let selected = parsed.disclosures.filter((d) => disclose.includes(d.name));
  const missing = disclose.filter((name) => !selected.some((d) => d.name === name));
  if (missing.length) throw new Error(`credential cannot disclose: ${missing.join(', ')}`);
  if (tamperDisclosures) selected = tamperDisclosures(selected);

  const jws = tamperJws ? tamperJws(parsed.jws) : parsed.jws;

  // typ 'kb+jwt' per the SD-JWT VC key-binding profile. Verified against the
  // credential's own `cnf` — so signing with any other key fails.
  const kbJwt = await new jose.SignJWT({ nonce, aud: audience })
    .setProtectedHeader({ alg: holderAlg || holder.alg || ES256, typ: 'kb+jwt' })
    .setIssuedAt()
    .sign(holder.privateKey);

  return [jws, ...selected.map((d) => d.raw), kbJwt].join('~');
}

/** Re-encodes a disclosure with a different value, keeping its salt and name. */
export function forgeDisclosureValue(disclosure, newValue) {
  const raw = Buffer.from(JSON.stringify([disclosure.salt, disclosure.name, newValue])).toString('base64url');
  return { ...disclosure, raw, value: newValue };
}

// --- OpenID4VP ---------------------------------------------------------------

/**
 * Fetches and reads the verifier's request object.
 *
 * `Accept: application/oauth-authz-req+jwt` is required, not optional: signed
 * transactions are served as a JWS and oid4vc-service answers 406 if the wallet
 * asks for something else. Paradym behaves this way, which is why request
 * signing is on for this stack at all.
 */
/**
 * Fetches the request object the way a wallet does.
 *
 * `requestUri` is preferred, and it is what the QR actually carries. It matters
 * now that more than one signer exists: the bank's transactions live on the bank
 * instance, published under its own path prefix, so a URL rebuilt from `base`
 * points at the wrong instance and 404s. A wallet never rebuilds this URL — it
 * uses the one it was given — and neither should the suite.
 *
 * The `base` + `transactionId` form is kept because the Age tests use it and the
 * age signer is served from the root.
 */
export async function fetchRequestObject({ base, transactionId, requestUri, qrData }) {
  // v2.1.1 puts the signed request object IN the QR (`request=<jws>`); v2.1.0
  // put a `request_uri` there. A wallet takes whichever the QR carries.
  if (qrData) {
    const params = new URL(qrData.replace(/^openid4vp:\/\//, 'https://placeholder/')).searchParams;
    const inline = params.get('request');
    if (inline) return { jws: inline, ...jose.decodeJwt(inline) };
    requestUri = params.get('request_uri');
    if (!requestUri) throw new Error(`neither request nor request_uri in the QR: ${String(qrData).slice(0, 120)}`);
  }
  const url = requestUri || `${base}/vp/request-object/${transactionId}`;
  const res = await fetch(url, {
    headers: { accept: 'application/oauth-authz-req+jwt' },
  });
  if (!res.ok) throw new Error(`request-object -> ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const jws = (await res.text()).trim();
  // A real wallet resolves client_id's DID and verifies this signature. The
  // suite reads the claims; DID resolution over did:web:localhost is covered by
  // the on-device run instead.
  return { jws, ...jose.decodeJwt(jws) };
}

/** Submits a presentation via direct_post. Does not assert success. */
/**
 * A holder REFUSING, as a wallet expresses it on the wire: the response arrives
 * for the right state but carries no `vp_token`.
 *
 * OpenID4VP also allows an OAuth `error=access_denied` form; the verifier treats
 * both as a refusal, because the alternative is telling the citizen that
 * verification failed when they simply said no.
 */
export async function declinePresentation({ base, state, error = 'access_denied', responseUri }) {
  return http(responseUri || `${base}/vp/response`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ state, error }),
  });
}

export async function submitPresentation({ base, state, queryId, presentation, responseUri }) {
  return http(responseUri || `${base}/vp/response`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ state, vp_token: JSON.stringify({ [queryId]: [presentation] }) }),
  });
}

/**
 * Answers a multi-credential request: one VP token carrying several
 * presentations, keyed by the DCQL query id each satisfies.
 *
 * The holder key is what ties them together. A wallet presenting two credentials
 * signs a Key Binding JWT for each with the SAME key, and that is what lets a
 * verifier treat two matching identifiers as correlation rather than two
 * credentials that happen to agree — so a test that wants to prove correlation
 * must be able to present a pair from DIFFERENT holders too, which is why this
 * takes already-built presentations rather than building them itself.
 *
 * @param {{base: string, state: string, presentations: Record<string, string>}} args
 */
export async function submitMultiPresentation({ base, state, presentations, responseUri }) {
  const vpToken = Object.fromEntries(Object.entries(presentations).map(([id, p]) => [id, [p]]));
  // response_uri comes from the request object the verifier signed. Same reason
  // as fetchRequestObject: the signer that holds this transaction decides where
  // the response goes, and it is not always at the root.
  return http(responseUri || `${base}/vp/response`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ state, vp_token: JSON.stringify(vpToken) }),
  });
}
