# Duit frontend staging deployment

This runbook applies to [frontend issue #21](https://github.com/JaedenTYY/duit-web/issues/21). The deployment-only workflow runs on manual dispatch from the repository's default branch, `main`. The workflow definition can move independently of the frontend release, which stays pinned to `26db883578588c44247bea65815d62eb78e92a25`. The separate Azure VM backend stays pinned to `9750d4c07fe7f4c9c7b1dc67b72d51af5aeb87f4`.

## Azure gate

Reauthenticate the Azure CLI interactively in your Terminal if the session has expired. Then check the primary environment and VM. These are read-only queries.

```bash
az login
az staticwebapp environment show -g rg-duit-stg-ea -n swa-duit-stg \
  --environment-name default --only-show-errors \
  --query '{state:status,lastUpdate:lastUpdatedOn}' -o json
az vm get-instance-view -g rg-duit-stg-ea -n vm-duit-stg-ea --only-show-errors \
  --query "instanceView.statuses[?starts_with(code, 'PowerState/')].code | [0]" -o tsv
```

Keep the VM deallocated. Keep uploads on hold while Azure remains stuck at `Uploading` unless Microsoft provides written recovery guidance explicitly permitting the next upload. The Portal Content Deployment detector returned an error. No published per-attempt cancellation has been identified. A GitHub-hosted runner changes the uploader client environment and still targets the same Azure service. Preserve the existing site and both domain bindings.

Record the terminal state and timestamp, or the relevant non-secret portion of Microsoft's guidance, on issue #21. The production action is gated by this operator decision. It does not log in to Azure's management plane with an additional credential.

## Prepare the artifact handoff

Use the existing local staging workspace and the reviewed candidate. Approve that reconstructed rollback bundle separately before publishing this payload. The repository is public, so this handoff eventually makes the packaged static assets visible. Publish only the two static bundles and three checksum/provenance files. Leave all other workspace files local. The payload branch holds only data and has no workflow.

From a checkout of the approved workflow code, create and verify a clean artifact repository. These commands read the existing artifacts without rebuilding them.

```bash
set -e
review_repo="$(git rev-parse --show-toplevel)"
staging="$HOME/Dev/duit-deployment/staging"
payload="$(mktemp -d "$staging/azure-actions-payload.XXXXXXXX")"
mkdir "$payload/frontend" "$payload/rollback"
cp -R "$staging/frontend/site" "$payload/frontend/site"
cp "$staging/frontend/dist-manifest.json" "$payload/frontend/"
printf '%s\n' '26db883578588c44247bea65815d62eb78e92a25' > "$payload/frontend/release-sha.txt"
cp -R "$staging/rollback/reconstructed-review/site" "$payload/rollback/site"
cp "$staging/rollback/reconstructed-review/source.sha256" "$payload/rollback/"
python3 "$review_repo/scripts/deployment/azure_staging_payload.py" "$payload"
git -C "$payload" init -b release-artifacts/azure-staging
git -C "$payload" -c core.autocrlf=false add -- frontend rollback
git -C "$payload" commit -m 'chore(deploy): stage checksum-pinned frontend and rollback assets'
git -C "$payload" rev-parse HEAD
```

After the payload is approved for publication, push only the new payload branch. Retain the printed full commit SHA for the workflow input. If that branch already exists, use a new reviewed artifact branch name or commit. Avoid force-pushing.

```bash
git -C "$payload" push https://github.com/JaedenTYY/duit-web.git HEAD:refs/heads/release-artifacts/azure-staging
```

The verifier compares the approved frontend manifest SHA-256 `73e118779e20c0bd6084befb4d7c66e29036675818cda3a299f4328fd3b7f645`, every one of its 42 files, `staticwebapp.config.json`, and `https://api.duit-now.my`. It also verifies the exact five-file reconstructed rollback manifest `b495e886dc8f74987127c86bf68f08a2ad0b31301e2a4f810af8a93ec2158eaa`. Substituting a different rollback requires a new review and pin.

## Configure GitHub and publish after approval

1. Review and separately approve merging the workflow-only PR into `main`. GitHub requires the workflow to exist on the default branch for manual dispatch. This does not change the pinned frontend branch. Keep the existing documentation PR separate.
2. In **duit-web → Settings → Environments**, create `azure-staging`. Limit deployment branches to `main` using **Selected branches and tags**. Configure a required reviewer and enable prevention of self-review when an independent reviewer is available. Disable administrator bypass. If a single person is the only reviewer, select a feasible review procedure before enabling uploads.
3. In Azure Portal, select **rg-duit-stg-ea → swa-duit-stg (Free) → Manage deployment token**. Copy the existing token directly into the GitHub **environment** secret `AZURE_STATIC_WEB_APPS_API_TOKEN`. A token is scoped to its Static Web App, so confirm the exact resource before adding it. The Azure action derives the target from this token. Keep debug logging disabled and avoid sharing the token or raw vendor logs.
4. Leave environment variable `AZURE_STAGING_UPLOADS_ALLOWED` unset or `false`. After the Azure gate and the operation have been explicitly approved and recorded on issue #21, set it to exactly `true`. Keep the VM deallocated for the static upload.
5. In **Actions → Duit Azure staging publish → Run workflow**, select `main`, operation `verify`, the full payload commit SHA, and leave `azure_gate_confirmed` unchecked. Confirm both bundles pass. This mode uses no environment secret.
6. For the approved publication, dispatch again with `deploy`, the same SHA, and the confirmation checked. Approve the pending environment job only after matching the operation, payload SHA and Azure evidence against the issue. Run once. Stop on an Azure failure or readback mismatch and record the run URL and controlled summary.
7. Check the workflow's HTTPS readback for both custom domains and the Azure default hostname. Return the environment variable to `false` when the authorized operation ends. Browser authentication and live API acceptance are separate checks that require authorization to start the backend VM.

The workflow grants `contents: read`, drops Git credential persistence, separates unprivileged verification from the environment upload job, and uses the pinned official Azure Action with app and API builds skipped. It sends neither a repo token nor an API directory to Azure. Deploy and rollback share a concurrency group with in-progress cancellation disabled. The summary reports controlled outcomes only. GitHub masks the configured secret, but the official action still emits vendor logs and its pinned source references a mutable Microsoft base image. Avoid enabling debug or publishing raw logs. Review new upstream action revisions independently.

[GitHub manual dispatch](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manually-run-a-workflow) · [GitHub environment protection](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments) · [Azure build configuration](https://learn.microsoft.com/en-us/azure/static-web-apps/build-configuration)

## Roll back to the landing page

The same manually dispatched workflow provides a distinct `rollback` mode. It uploads only the reviewed five-file landing package at the same immutable payload SHA. Reapply the Azure gate, require explicit approval for rollback, and use the same GitHub environment controls. Verify both custom domains and the Azure default hostname serve the original landing index and CSS, and that login and registration paths return the branded 404. The GitHub job reads these back automatically. Review the six blocked provider login routes and headers in Azure as an additional acceptance check. If Azure is stuck again, preserve the live content and get Microsoft guidance before another upload.

## Vercel fallback feasibility

1. **Plan eligibility.** Vercel Hobby is limited to personal, non-commercial use. Confirm the project fits the terms before selecting it. A paid plan or a new project requires separate approval.
2. **Buildless preview.** Assemble a local Vercel Build Output API v3 wrapper. Keep the verified 42-file Azure payload and manifest unchanged. Copy those static bytes to `.vercel/output/static/` and create provider routing in `.vercel/output/config.json`. Use filesystem-first routing, preserve SPA rewrites for navigation, return 404 for missing assets and hide the Azure config path. Translate the approved security headers. Create no Functions or middleware. Prepare the reconstructed landing as a second separately verified static package. After approval, `vercel deploy --prebuilt` can publish the preview without rebuilding.
3. **Acceptance.** Verify byte hashes, the JS/CSS MIME types, deep-link refresh, missing assets, and security headers on the preview. Keep the API origin fixed at `https://api.duit-now.my`. The `.vercel.app` preview has a different site origin and is suitable for static smoke tests. Full credentialed CORS, CSRF, same-site cookie and session tests belong on the approved sibling hostname with the VM started under separate approval.
4. **Cutover.** Inventory the current DNS records, confirm existing DNS ownership and the Vercel-provided verification records and certificates, then seek approval before changing the app and apex records. Keep Azure and its custom domains intact as the rollback target. No backend or API DNS change is required for this plan.
5. **Rollback.** Keep the previous Vercel deployment reference and the reviewed landing artifact. Hobby instant rollback targets the immediately previous production deployment. For a host migration failure, restore the recorded DNS records only after approval, then recheck both hostnames and TLS. DNS propagation can delay recovery.

[Vercel Hobby eligibility](https://vercel.com/docs/plans/hobby) · [Vercel Build Output API](https://vercel.com/docs/build-output-api/configuration) · [Vercel custom domains](https://vercel.com/docs/domains/working-with-domains/add-a-domain) · [Vercel rollback](https://vercel.com/docs/instant-rollback)
