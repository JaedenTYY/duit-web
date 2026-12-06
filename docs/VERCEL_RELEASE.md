# Duit controlled Vercel release

This workflow uses the existing `duit-web` project in the personal `jaedentyys-projects` Hobby scope. The workflow runs from GitHub `main`, and the application bytes always come from the reviewed SHA in `.github/vercel/release.json`. The qualified release branch is `deploy-azure-production`. The separate Azure backend and Azure Static Web Apps rollback path remain in place. Track the rollout in [issue #21](https://github.com/JaedenTYY/duit-web/issues/21).

## Current gates

- Frontend freeze `7f121086e0a24d9bf63555dff333cbd5233f9db6` includes [avatar PR #36](https://github.com/JaedenTYY/duit-web/pull/36). Its three exact post-merge workflows passed. Manifest SHA-256 is `ed1f245fd573029085b37d83ec3f4ddd4ff3976a0d1b75da5690544feb30c06b`. The approved backend and OpenAPI artifact are unchanged. Keep previous immutable frontend and landing artifacts available.

- The private backend's four exact workflow runs passed when queried by the maintainer. Authenticated jobs repeat that check using an Actions-read credential limited to `duit-api`.
- The general npm Vercel CLI launcher reported High/Critical advisories. The workflow installs the separately distributed official Linux AMD64 native CLI 68.6.0 directly from a reviewed npm lockfile. This distribution passed its complete npm audit. The workflow rechecks the audit and binary version before receiving the deployment token. The authenticated path remains to be tested. [Vercel native CLI distributions](https://github.com/vercel/vercel#native-cli-binaries)
- Operator authorization is required for the VM, Preview upload, DNS changes and public production publication. Preview requires verified deployment of the matching backend, confirmed in its deployment evidence and a current `/api/ping` response.

## Vercel Dashboard setup

Set these controls before linking Git. Keep the existing deployment IDs, aliases and rollback materials recorded privately.

| Vercel setting | Value |
| --- | --- |
| Build and Deployment → Framework Preset | Vite |
| Root Directory | Repository root, leave directory blank if the dashboard represents root that way |
| Node.js Version | `22.x`. GitHub runners require Node `22.23.5` and npm `10.9.9`. |
| Install, Build and Output | `npm ci`, `npm run build`, `dist` |
| Environment Variables → Preview and Production | `VITE_API_BASE_URL` = `https://api.duit-now.my` |
| Build and Deployment → Ignored Build Step | **Don't build anything**. This project-wide control covers older branches without `vercel.json`. |
| Environments → Production → Branch Tracking | `deploy-azure-production`. Disable **Auto-assign Custom Production Domains**. |
| Deployment Protection | Vercel Authentication, **Standard Protection**. Confirm unauthenticated access to the immutable Preview is challenged. |

The proposed root `vercel.json` disables Git-triggered deployments on `main` when merged. The dashboard ignore setting is important because the production branch intentionally remains on its approved release SHA and lacks that file. Vercel may record canceled build attempts. Confirm the global skip and no-alias controls are visible and saved before choosing **Settings → Git → Connect Git Repository**. Use GitHub App access limited to `JaedenTYY/duit-web` where the installation offers that choice. If either pre-link control is unavailable, keep Git disconnected and obtain Vercel confirmation before linking. Verify the existing production URL and aliases immediately after connecting. Leave the Azure upload switch `false`. [Vercel Git configuration](https://vercel.com/docs/project-configuration/git-configuration) · [Ignored Build Step](https://vercel.com/docs/project-configuration/project-settings#ignored-build-step) · [Hobby deployment protection](https://vercel.com/docs/deployment-protection)

## GitHub environments and credentials

Create `vercel-preview` and `vercel-production` under **Settings → Environments**. Use **Selected branches and tags** and allow only `main`. Require approval for `vercel-production` and disable administrator bypass if the repository offers it. The repository is public, so required reviewers are available under GitHub's documented plans. With one maintainer, leave **Prevent self-review** off and require a deliberate review after the authorized dispatch. With a second trusted reviewer, enable it and require independent approval. These are GitHub controls and work independently of Vercel Hobby. Keep both upload switches `false` during preparation. [GitHub environment protection](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments#deployment-protection-rules)

Configure these values directly in the selected environment. Do not place them in repository secrets, local dotfiles for this workflow, issues or Vercel build variables.

| Kind | Name | Value |
| --- | --- | --- |
| Secret | `VERCEL_TOKEN` | Short-lived Vercel token scoped to the existing personal Hobby scope. If only scope-wide deployment access is offered, use the shortest practical expiry. |
| Secret | `VERCEL_AUTOMATION_BYPASS_SECRET` | Dedicated project-scoped credential for authenticated CI requests to the protected immutable deployment. Install only after operator approval of this Vercel access method. The workflow checks anonymous access separately and keeps protection enabled. Use the header only and rotate or revoke after qualification. |
| Secret | `DUIT_BACKEND_CI_READ_TOKEN` | Short-lived fine-grained GitHub token selecting only `JaedenTYY/duit-api`, with **Actions: Read-only** and automatically assigned metadata read. It is used only in a separate backend verification step. |
| Variable | `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID` | The existing project and owner IDs from the dashboard Project and Scope settings. |
| Variable | `VERCEL_SCOPE` | `jaedentyys-projects` |
| Variable | `DUIT_VERCEL_UPLOADS_ALLOWED` | `false` until that environment is authorized. |
| Variable | `DUIT_VERIFIED_BACKEND_SHA` | Leave unset until the deployed exact backend release, Flyway and health have been verified. |
| Production variable | `DUIT_VERCEL_PRODUCTION_ROUTE` | `azure-bootstrap` for the first custom-domain rollout from Azure, or `vercel-steady` once an approved Vercel deployment actually serves that domain. Required explicitly. |
| Bootstrap variable | `DUIT_VERCEL_PRODUCTION_ALIAS` | Existing or selected project-generated production hostname (`duit-web…vercel.app`), with no scheme. The operator must approve publishing to that hostname separately from public DNS. |
| Steady-state variable | `DUIT_VERCEL_ROLLBACK_ID` | Previously serving deployment ID, confirmed Ready and mapped to the custom hostname. Leave unset for bootstrap. |
| Steady-state variable | `DUIT_VERCEL_CNAME` | Exact Vercel CNAME target for `app.duit-now.my` as shown in the existing project's Domains panel. |

Create the Vercel token under **Account Settings → Tokens** and the GitHub token under **Settings → Developer settings → Personal access tokens → Fine-grained tokens**. Use GitHub's environment **Add secret** form and enter the values yourself. Credentials are used only by approved jobs on `main`. Keep the Actions toolkit and upload client checks enabled. [Vercel automation authentication](https://vercel.com/docs/deployment-protection/methods-to-bypass-deployment-protection/protection-bypass-automation)

## Release execution and evidence

1. After the workflow is reviewed and merged on `main`, go to **Actions → Duit Vercel release → Run workflow**. Choose `main` and `verify`. This builds from the approved source with `npm ci`, verifies the public frontend CI runs and exact backend OpenAPI provenance, compares all 47 hashes, and packages 46 public files. Only the verified Azure routing config is omitted. The Build Output API overlay preserves CSP, caching, MIME delivery, SPA fallback and true asset 404s. The output contains no Functions or middleware.
2. After the backend passes live gates and a Preview upload is explicitly approved, set the Preview switch and recognized backend SHA, then choose `preview`. The job verifies the private backend runs and the archive digest before receiving upload credentials. It explicitly targets Preview and verifies the immutable deployed files, protected anonymous response, headers, direct routes and asset 404s. In the Vercel owner browser, verify mobile #27, outage handling, onboarding rendering, tour and reduced motion without changing the API CORS allowlist. Full authenticated onboarding and device-local avatar selection, reload, account switching and deletion cleanup require the final same-site host. Verify the privacy copy and mobile Save again on a physical device.
3. Once production publication is separately approved, choose `publish`. The workflow verifies a protected Preview, pauses at `vercel-production`, then reuses the same verified tar and stages it with `--prod --skip-domain`. It verifies the staged production artifact before calling `vercel promote`. Promoting the Preview itself would trigger a rebuild. The route and rollback gates below determine which production host is checked. [Vercel promotion behavior](https://vercel.com/docs/deployments/promoting-a-deployment)

### First production release and DNS cutover

1. Use `azure-bootstrap` while the public hostname still serves the verified Azure landing page. In the Vercel project, record the project-generated production hostname. Confirm no unrelated custom domains would be moved by promotion. Keep the Hostinger record unchanged. The workflow checks the Azure landing hash and CNAME, publishes only after production approval, and then verifies both the generated Vercel hostname and the unchanged Azure-hosted custom hostname. A previously generated Vercel alias is not proof of a rollback under `app.duit-now.my`.
2. Obtain the exact custom-domain CNAME and any ownership TXT from the existing project's **Settings → Domains**. Begin the cutover only after the generated Vercel hostname passed verification and the operator separately approved Hostinger changes. Before editing, record the old `app` CNAME `ashy-field-0378c5600.4.azurestaticapps.net.` with TTL 300 and verify the existing HTTPS landing. Keep the Azure custom-domain binding and both landing artifacts. Limit edits to the approved `app` record and required verification TXT. Preserve the apex, API hostname, nameservers, Gmail OAuth callback and Google verification records. Verify authoritative and public DNS and HTTPS before full-stack acceptance. [Vercel custom domains](https://vercel.com/docs/domains/set-up-custom-domain)
3. For first-cutover recovery, obtain rollback approval and restore the exact previous Hostinger CNAME and TTL. Check both authoritative nameservers, a public resolver and HTTPS landing bytes after propagation. Keep the Vercel deployment and Azure bindings available. If the workflow fails before DNS cutover, leave the Azure route intact and investigate the generated alias. Vercel Instant Rollback is not the first-cutover recovery plan.

### Subsequent production releases

Use `vercel-steady` only once a known-good Vercel release is serving `app.duit-now.my`. Record its deployment ID and the effective Vercel CNAME. The workflow requires both before staging and verifies the public alias and bytes after promotion. Hobby Instant Rollback can restore the recorded immediately preceding deployment if it previously served production. Verify the returned deployment ID, public bytes and health after approved rollback. Keep native automatic deployment blocked and confirm auto-assignment remains disabled after a rollback or any undo. Use the documented DNS fallback if Instant Rollback is unavailable. [Vercel Hobby rollback eligibility](https://vercel.com/docs/instant-rollback)

Leave upload flags `false` when authorized work ends. Backend rollback remains separate. Verify compatibility with V13 before using an earlier image, or recover into an isolated V11.2 target and reconcile subsequent writes and account deletions before any approved promotion.
