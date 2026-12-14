# Edits for the "Age Assurance Reference" page (for Anand)

The sandbox is live at https://sandbox-rc.sunbird.org. Four edits to the page.

## 1. Props

| Prop | Value |
|---|---|
| `sandboxUrl` | `https://sandbox-rc.sunbird.org` |
| `walletUrl` | `https://sandbox-rc.sunbird.org/downloads/wallet.apk` |
| `mobileVerifierUrl` | `https://sandbox-rc.sunbird.org/downloads/verifier-mobile.apk` |

## 2. "Open the sandbox" button → the sandbox page, not the verifier

The button links `{{ verifierUrl }}` today, which skips steps 1.1–2.1. In `renderVals()` add:

```js
sandboxPageUrl: (this.props.sandboxUrl ?? 'https://sandbox.example.org') + '/sandbox/',
```

and change the button's `href` from `{{ verifierUrl }}` to `{{ sandboxPageUrl }}`.

## 3. Device text (the sandbox wallet is Android only)

Before: "a laptop and an Android or iOS phone. No accounts to create; the demo wallet opens in the browser or installs from a link."

After: "a laptop and an Android phone. No accounts to create; the demo wallet installs from a link."

## 4. Accessibility note (optional)

COSS red `#CF5947` on white is about 3.9:1, below WCAG AA (4.5:1) for small text such as the nav and buttons. A slightly darker red for small text would pass. The sandbox page uses the palette unchanged so it matches this page.
