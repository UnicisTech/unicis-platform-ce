## Summary

<!-- What changes and why. Link the work package (OP#...). -->

## Merge checklist

- [ ] **Bearer**: the `bearer_scan` job is green (zero findings). Open `bearer-report.html` in the job artifacts if it failed; fix the finding, or add `// bearer:disable <rule_id>` with a reason on the line above.
- [ ] **SBOM**: the `sbom_syft` job is green. If it failed, run `npm run sbom` (or download the files from the job artifacts) and commit `sbom-cyclonedx.xml` and `sbom-spdx.json`.
- [ ] **Tests**: the `test` job is green.
- [ ] **design.md / i18n**: new strings exist in all 7 locales; new features have Matomo events and GlitchTip tagging.
