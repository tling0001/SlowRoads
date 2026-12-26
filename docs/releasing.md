# Releasing

The release workflow runs on pushes to `main` and builds the macOS, Windows, and unsigned iOS installers as workflow artifacts. A push never creates or edits a GitHub release. To publish, run the workflow manually (Actions → Build release installers → Run workflow) and tick **Create or update the GitHub release after building**; only then is the `v<version>` release created or updated. The app version comes from `package.json`. Before publishing, GitHub Actions extracts the matching `## [version]` section from the root `RELEASE_NOTES.md`; the build fails if that section is missing. Keep the newest section at the top and make its version match `package.json` exactly.

## iOS unsigned IPA

The iOS job runs on macOS, initializes the generated Tauri iOS project, disables code signing, and packages the resulting app as `Slow-Roads-iOS-unsigned.ipa`. The IPA is uploaded as a workflow artifact, and attached to the GitHub release when the release checkbox is ticked.

The unsigned IPA is for sideloading and testing only. It cannot be installed through the App Store or distributed through TestFlight.

## macOS signing

Configure these repository Actions secrets for a trusted macOS release:

- `APPLE_CERTIFICATE`: base64-encoded exported `.p12` signing certificate
- `APPLE_CERTIFICATE_PASSWORD`: password for the `.p12` file
- `APPLE_SIGNING_IDENTITY`: certificate identity, such as `Developer ID Application: Example (TEAMID)`
- `APPLE_ID`: Apple Developer account email
- `APPLE_PASSWORD` or `APPLE_APP_SPECIFIC_PASSWORD`: app-specific password for notarization
- `APPLE_TEAM_ID`: Apple Developer Team ID; this may also be configured as a repository variable

When all values are present, the workflow imports the certificate and builds a signed/notarized universal DMG for Intel and Apple-silicon Macs.

If Developer ID credentials are missing, the workflow builds an ad hoc-signed universal DMG and verifies the app bundle with `codesign --verify --deep --strict`. Ad hoc signing preserves bundle integrity but is not trusted by Gatekeeper. Users may still need to remove quarantine or use macOS Privacy & Security controls. A Developer ID signed and notarized release is required for normal end-user installation without warnings.

For an app copied from the DMG, the quarantine command is:

```sh
xattr -dr com.apple.quarantine "/Applications/Slow Roads.app"
open "/Applications/Slow Roads.app"
```

If the app still does not launch, collect the exact macOS diagnostic with:

```sh
spctl --assess --type execute --verbose=4 "/Applications/Slow Roads.app"
codesign --verify --deep --strict --verbose=4 "/Applications/Slow Roads.app"
```
