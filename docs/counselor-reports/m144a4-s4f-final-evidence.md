# M-144A4-S4F final disposable evidence closure

Decision: FINAL PASS DISPOSABLE ONLY / HOSTED BLOCKED. Runtime f47ec589dcbd85106fc1ee706098890271e1cc00, S3 evidence 7377acd9d666d401aad1fdec96f7fe2b6ee7433a, R1 governance 33a06873f8b4fbf233a23e28ba91dfd271f0755d unchanged.

Verified GitHub runs (completed, success, attempt 1, one successful job each; exact tested SHA, tree and log counts):
- S4C: 41b2523b39c9e6f89319dd4613bd9fda6ad99269, tree ae2916525bfc8849ec2055ead949f083665e47cf, run 43557167921, job 132332523872, 28/28 current tests and 5/5 historical tests, zero failures, marker M144A4_S4C_SYNTHETIC_METADATA_PASS_HOSTED_BLOCKED.
- S4D: f23adef5fb0ddeca9bce27ccd43983cd40130133, tree be7dea5b6d8ade5364f219372447702edb4785be, run 43558693657, job 132337277341, 78/78 current tests and 28/28 historical tests, zero failures, marker M144A4_S4D_ADVERSARIAL_METADATA_PASS_HOSTED_BLOCKED.
- S4E: 2051600977c98cdbf46d33817fd771a32d3cf839, tree d28602c476aa1e5c9dd91b11ce3c58565bdb598f, run 43559272925, job 132339105655, 54/54 current tests and 78/78 historical tests, zero failures, marker M144A4_S4E_DISPOSABLE_TRANSPORT_PASS_HOSTED_BLOCKED.
- S4F: dc209c08d424feb3a81981f0ac8b6acd46922fd6, tree 88d790d578bcc1bbfc47839e5b255a07cc2911ea, run 43561698611, job 132346619658, 66/66 current tests and 54/54 historical tests, zero failures, marker M144A4_S4F_ATOMIC_TRANSPORT_PASS_HOSTED_BLOCKED.

S4F actual log markers: M144A4_S4F_ATOMIC_SIX_GET_SNAPSHOT_PASS, M144A4_S4F_CONCURRENT_ISOLATION_PASS, M144A4_S4F_SOCKET_AND_TEMP_CERT_CLEANUP_PASS. 66/66 S4F tests and 54/54 historical S4E tests. 48 staged faults. S4F tested tree 88d790d578bcc1bbfc47839e5b255a07cc2911ea remains immutable; closure is a separate additions-only successor, not a new runtime candidate. Current closure CI is a source audit, not another hosted or transport result. Run evidence was verified from GitHub before recording; offline audit checks pinned recorded provenance and Git objects, not live GitHub API. All 36 protected objects identical.

No hosted access, no production access, no deployment, no migrations, no writers. All 13 hosted gates unverified; synthetic evidence cannot promote gates. Actual hosted authorization remains pending independent review and verified read-only/isolation. Synthetic precommitted generation protocol is not hosted support; double sweep cannot observe transient changes between reads. CI markers are not external attestation. No claim of hosted readiness. No additional metadata rehearsal is required by this closure.
