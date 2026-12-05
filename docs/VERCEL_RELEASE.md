# Duit controlled Vercel release

This workflow uses the existing `duit-web` project in the personal `jaedentyys-projects` Hobby scope. The workflow runs from GitHub `main`, and the application bytes always come from the reviewed SHA in `.github/vercel/release.json`. The qualified release branch is `deploy-azure-production`. The separate Azure backend and Azure Static Web Apps rollback path remain in place. Track the rollout in [issue #21](https://github.com/JaedenTYY/duit-web/issues/21).

## Current gates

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
| Production variable | `DUIT_VERCEL_ROLLBACK_ID` | Previously serving deployment ID, confirmed Ready and mapped to the custom hostname prior to promotion. |
| Production variable | `DUIT_VERCEL_CNAME` | Exact Vercel CNAME target for `app.duit-now.my` as shown in the existing project's Domains panel. |

Create the Vercel token under **Account Settings → Tokens** and the GitHub token under **Settings → Developer settings → Personal access tokens → Fine-grained tokens**. Use GitHub's environment **Add secret** form and enter the values yourself. Credentials are used only by approved jobs on `main`. Keep the Actions toolkit and upload client checks enabled. [Vercel automation authentication](https://vercel.com/docs/deployment-protection/methods-to-bypass-deployment-protection/protection-bypass-automation)

## Release execution and evidence

1. After the workflow is reviewed and merged on `main`, go to **Actions → Duit Vercel release → Run workflow**. Choose `main` and `verify`. This builds from the approved source with `npm ci`, verifies the public frontend CI runs and exact backend OpenAPI provenance, compares all 44 hashes, and packages 43 public files. Only the verified Azure routing config is omitted. The Build Output API overlay preserves CSP, caching, MIME delivery, SPA fallback and true asset 404s. The output contains no Functions or middleware.
2. After the backend passes live gates and a Preview upload is explicitly approved, set the Preview switch and recognized backend SHA, then choose `preview`. The job verifies the private backend runs and the archive digest before receiving upload credentials. It explicitly targets Preview and verifies the immutable deployed files, protected anonymous response, headers, direct routes and asset 404s. In the Vercel owner browser, verify mobile #27, outage handling, onboarding rendering, tour and reduced motion without changing the API CORS allowlist. Full authenticated onboarding requires the final same-site host.
3. Before a Hostinger change, obtain the exact CNAME and any proof TXT record under **Settings → Domains**, capture the current DNS record and rollback values, and obtain separate approval. The current authoritative app CNAME is `ashy-field-0378c5600.4.azurestaticapps.net.` and the recorded TTL is 300. Update only the approved app record and any approved verification record. Preserve the apex landing page, API A record, nameservers, Gmail OAuth callback and Google records. Verify authoritative and public DNS and the final certificate. Ask Vercel for help if attaching the domain would unexpectedly publish an unapproved existing deployment. [Vercel custom domains](https://vercel.com/docs/domains/set-up-custom-domain)
4. Once production publication is approved, choose `publish`. The workflow verifies a protected Preview, then pauses at `vercel-production`. Compare its complete byte-verification evidence with the earlier browser acceptance. After explicit review, it reuses the same tar and deploys it with `--prod --skip-domain`. It verifies the staged production artifact before `vercel promote` and verifies the final public asset hashes after alias assignment. Promoting a Preview directly would trigger a rebuild, so publication promotes only the staged production deployment. The workflow records deployment and rollback IDs in its summary. Link that evidence and approval in #21. [Vercel promotion behavior](https://vercel.com/docs/deployments/promoting-a-deployment)
5. Leave the upload flags `false` when work ends. For authorized frontend rollback, use Vercel **Instant Rollback** to the recorded immediately previous production deployment, then verify the custom-domain bytes and health. Hobby rollback covers the immediately preceding production release. Restore the former Hostinger CNAME only with approval if rolling the domain back to Azure Static Web Apps. Preserve both providers' artifacts. For backend rollback, verify prior application compatibility with V13 or restore the validated V11.2 backup to an isolated target and reconcile subsequent writes and deletions before promotion. [Vercel Instant Rollback](https://vercel.com/docs/instant-rollback)
