"""Verify the pinned build, package it, and check explicitly targeted Vercel releases."""
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlencode, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

HERE = Path(__file__).resolve().parent
AZURE_CONFIG = 'staticwebapp.config.json'
AZURE_LANDING_CNAME = 'ashy-field-0378c5600.4.azurestaticapps.net'
AZURE_LANDING_INDEX = '6d8c269e9e1f4abdaf936e304c82d4076ef9a5bd00dae4fc1f1652b68b9e3bf3'


def require(condition, message):
    if not condition:
        raise SystemExit(message)


def digest(data):
    return hashlib.sha256(data).hexdigest()


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


HTTP = build_opener(NoRedirect())


def request(url, headers=None):
    try:
        with HTTP.open(Request(url, headers=headers or {}), timeout=15) as reply:
            return reply.status, reply.headers, reply.read(8 * 1024 * 1024 + 1)
    except HTTPError as error:
        return error.code, error.headers, b''
    except (OSError, URLError):
        raise SystemExit('HTTPS request failed') from None


def read_json(url, headers=None):
    status, _, body = request(url, headers)
    require(status == 200, f'API request returned HTTP {status}')
    return json.loads(body)


def verify_runs(release, side, token=None):
    frontend = side == 'frontend'
    repo = 'duit-web' if frontend else 'duit-api'
    commit = release[side]
    branch = 'deploy-azure-production' if frontend else 'main'
    headers = {'Authorization': f'Bearer {token}'} if token else None
    for run_id, workflow in release['runs'][repo].items():
        run = read_json(f'https://api.github.com/repos/JaedenTYY/{repo}/actions/runs/{run_id}', headers)
        require(
            (run['head_sha'], run['head_branch'], run['event'], run['status'], run['conclusion'], run['path'])
            == (commit, branch, 'push', 'completed', 'success', f'.github/workflows/{workflow}.yml'),
            f'{repo} {workflow} release gate failed',
        )
        print(f'CI PASS {repo}/{workflow} run={run_id} commit={commit}')


def verify_source(release, source):
    actual = subprocess.check_output(['git', '-C', source, 'rev-parse', 'HEAD'], text=True).strip()
    require(actual == release['frontend'], 'Frontend checkout SHA mismatch')
    provenance = json.loads((source / 'openapi.provenance.json').read_bytes())
    require(provenance['backendCommit'] == release['backend'], 'OpenAPI backend provenance mismatch')
    require(provenance['openApiSha256'] == release['openapiSha256'], 'OpenAPI provenance hash mismatch')
    require(digest((source / 'openapi.json').read_bytes()) == release['openapiSha256'], 'OpenAPI checksum mismatch')


def verify_directory(root, expected):
    actual = {}
    for path in root.rglob('*'):
        require(not path.is_symlink(), 'Static payload contains a link')
        if path.is_file():
            actual[path.relative_to(root).as_posix()] = digest(path.read_bytes())
    require(actual == expected, 'Static files or checksums differ from the approved manifest')


def package(dist, staging, manifest):
    verify_directory(dist, manifest)
    output = staging / '.vercel' / 'output'
    shutil.copytree(dist, output / 'static', ignore=shutil.ignore_patterns(AZURE_CONFIG))
    shutil.copyfile(HERE / 'output-config.json', output / 'config.json')


def expect_full_bundle(staging, public):
    output = staging / '.vercel' / 'output'
    require({p.name for p in output.iterdir()} == {'config.json', 'static'}, 'Unexpected Vercel output')
    require((output / 'config.json').read_bytes() == (HERE / 'output-config.json').read_bytes(), 'Routing overlay changed')
    verify_directory(output / 'static', public)


def verify_host(origin, public, headers, protected):
    if protected:
        status, _, _ = request(origin + '/')
        require(status in (301, 302, 303, 307, 308, 401, 403), f'Preview protection failed HTTP {status}')
    overlay = json.loads((HERE / 'output-config.json').read_bytes())
    required = overlay['routes'][0]['headers']
    mime_types = {'.js': {'text/javascript', 'application/javascript'}, '.css': {'text/css'}, '.html': {'text/html'}}
    expected_paths = public | {route: public['index.html'] for route in ('', 'login', 'dashboard')}
    for name, sha in expected_paths.items():
        status, response, body = request(f'{origin}/{quote(name)}', headers)
        require(status == 200 and digest(body) == sha, f'Hosted asset mismatch for /{name} HTTP {status}')
        mime = mime_types.get(Path(name).suffix, {'text/html'} if name in ('', 'login', 'dashboard') else None)
        if mime:
            require(response.get_content_type() in mime, f'Unexpected MIME type for /{name}')
        for key, value in required.items():
            require(response.get(key) == value, f'Unexpected {key} for /{name}')
    for name in (AZURE_CONFIG, 'assets/duit-release-missing.js', 'api/duit-release-missing', 'missing.css'):
        status, _, _ = request(f'{origin}/{name}', headers)
        require(status == 404, f'Expected genuine 404 for /{name}, got HTTP {status}')
    print(f'HOSTED PASS files={len(public)} origin={origin}')


def verify_cname(origin, expected):
    host = urlsplit(origin).hostname
    for nameserver in ('hyperion.dns-parking.com', 'atlas.dns-parking.com', '1.1.1.1'):
        answer = subprocess.run(['dig', '+time=3', '+tries=1', '+short', '@' + nameserver, 'CNAME', host], capture_output=True, text=True, timeout=8)
        require(answer.returncode == 0 and answer.stdout.strip().lower().rstrip('.') == expected, 'Final hostname CNAME gate failed')


def verify_azure_landing(origin):
    verify_cname(origin, AZURE_LANDING_CNAME)
    status, _, body = request(origin + '/')
    require(status == 200 and digest(body) == AZURE_LANDING_INDEX, 'Existing Azure landing page did not match the rollback evidence')


def production_route(public_origin, inspect):
    route = os.environ.get('DUIT_VERCEL_PRODUCTION_ROUTE')
    rollback = os.environ.get('DUIT_VERCEL_ROLLBACK_ID', '')
    if route == 'azure-bootstrap':
        require(not rollback, 'Clear the Vercel rollback ID for the Azure DNS bootstrap')
        alias = os.environ.get('DUIT_VERCEL_PRODUCTION_ALIAS', '')
        require(re.fullmatch(r'duit-web(?:-[a-z0-9-]+)?\.vercel\.app', alias), 'Reviewed Vercel production hostname is missing')
        verify_azure_landing(public_origin)
        return f'https://{alias}', f'DNS rollback {AZURE_LANDING_CNAME}'

    require(route == 'vercel-steady', 'Select the approved production route explicitly')
    require(re.fullmatch(r'dpl_[A-Za-z0-9]+', rollback), 'Approved rollback deployment is missing')
    cname = os.environ.get('DUIT_VERCEL_CNAME', '').lower().rstrip('.')
    require(re.fullmatch(r'[a-z0-9][a-z0-9.-]*\.(?:vercel-dns\.com|vercel-dns-\d+\.com|vercel-dns-\d+\.net)', cname), 'Approved Vercel CNAME is missing')
    verify_cname(public_origin, cname)
    previous = inspect(rollback)
    require(previous.get('target') == 'production' and previous.get('aliasAssigned'), 'Rollback target is not serving production')
    current = inspect(urlsplit(public_origin).hostname)
    require(current.get('id') == rollback, 'Final hostname does not resolve to the approved current Vercel deployment')
    status, _, _ = request(public_origin + '/')
    require(status == 200, f'Final hostname is not serving valid HTTPS content HTTP {status}')
    return public_origin, f'Vercel Instant Rollback {rollback}'


def publish(mode, release, staging, public):
    expect_full_bundle(staging, public)
    require(os.environ.get('DUIT_VERCEL_UPLOADS_ALLOWED') == 'true', 'Vercel uploads are disabled')
    require(os.environ.get('DUIT_VERIFIED_BACKEND_SHA') == release['backend'], 'Backend runtime attestation missing')
    ping = read_json(release['apiOrigin'] + '/api/ping').get('data') or {}
    require(ping.get('status') == 'ok' and ping.get('service') == 'duit-backend', 'Backend ping unavailable')
    project = os.environ.get('VERCEL_PROJECT_ID', '')
    org = os.environ.get('VERCEL_ORG_ID', '')
    scope = os.environ.get('VERCEL_SCOPE', '')
    token = os.environ.get('VERCEL_TOKEN', '')
    bypass = os.environ.get('VERCEL_AUTOMATION_BYPASS_SECRET', '')
    require(re.fullmatch(r'prj_[A-Za-z0-9]+', project) and re.fullmatch(r'(?:team_)?[A-Za-z0-9]+', org), 'Vercel project identifiers are missing or invalid')
    require(scope == 'jaedentyys-projects' and token and bypass, 'Vercel scope or environment credentials are missing')
    hosted_headers = {'x-vercel-protection-bypass': bypass}
    query = '?' + urlencode({'teamId': org}) if org.startswith('team_') else ''
    auth = {'Authorization': f'Bearer {token}'}
    settings = read_json(f'https://api.vercel.com/v9/projects/{project}{query}', auth)
    require((settings.get('id'), settings.get('name'), settings.get('accountId')) == (project, 'duit-web', org), 'Unexpected account or project')

    def inspect(deployment):
        info = read_json(f'https://api.vercel.com/v13/deployments/{deployment}{query}', auth)
        require(info.get('projectId') == project and info.get('readyState') == 'READY', 'Wrong Vercel project or target is not Ready')
        return info

    if mode == 'production':
        production_origin, rollback_plan = production_route(release['publicOrigin'], inspect)

    (staging / '.vercel' / 'project.json').write_text(json.dumps({'projectId': project, 'orgId': org, 'projectName': 'duit-web'}))
    cli = os.environ['VERCEL_CLI']

    def command(*args):
        try:
            result = subprocess.run([cli, *args, '--scope', scope, '--token', token], cwd=staging, capture_output=True, text=True, timeout=480)
        except (subprocess.TimeoutExpired, OSError):
            raise SystemExit(f'Vercel {args[0]} timed out or could not start. Review the Vercel dashboard.') from None
        require(result.returncode == 0, f'Vercel {args[0]} failed exit={result.returncode}. Review the Vercel dashboard.')
        return result.stdout.strip()

    target = ['--prod', '--skip-domain'] if mode == 'production' else ['--environment', 'preview']
    origin = command('deploy', '--prebuilt', '--yes', *target,
                     '--meta', f'duitFrontendSha={release["frontend"]}',
                     '--meta', f'duitBackendSha={release["backend"]}',
                     '--meta', f'duitManifestSha256={release["manifestSha256"]}')
    require(re.fullmatch(r'https://duit-[a-z0-9-]+-jaedentyys-projects\.vercel\.app', origin), 'Unexpected immutable deployment origin')
    deployed = inspect(urlsplit(origin).hostname)
    expected_targets = ('production',) if mode == 'production' else (None, 'preview')
    require('target' in deployed and deployed['target'] in expected_targets, 'Unexpected Vercel deployment target')
    require(deployed.get('aliasAssigned') is False and not deployed.get('alias'), 'Unexpected or unverified alias assignment')
    deployment_id = deployed.get('id', '')
    require(re.fullmatch(r'dpl_[A-Za-z0-9]+', deployment_id), 'Missing immutable deployment ID')
    verify_host(origin, public, hosted_headers, protected=True)
    print(f'VERCEL {mode} verified {deployment_id} {origin} frontend={release["frontend"]} manifest={release["manifestSha256"]}')
    if mode == 'production':
        print(f'Production rollback {rollback_plan}')
        command('promote', deployment_id, '--yes')
        require(inspect(urlsplit(production_origin).hostname).get('id') == deployment_id, 'Production alias points elsewhere')
        verify_host(production_origin, public, {}, protected=False)
        if production_origin != release['publicOrigin']:
            verify_azure_landing(release['publicOrigin'])
            print('BOOTSTRAP PASS Vercel production hostname verified; custom domain still serves the Azure landing page')


def main():
    release = json.loads((HERE / 'release.json').read_bytes())
    manifest_bytes = (HERE / 'dist-manifest.json').read_bytes()
    require(digest(manifest_bytes) == release['manifestSha256'], 'Approved static manifest changed')
    require(digest((HERE / 'output-config.json').read_bytes()) == release['overlaySha256'], 'Approved routing overlay changed')
    manifest = json.loads(manifest_bytes)
    require(len(manifest) == release['distFiles'] and AZURE_CONFIG in manifest, 'Unexpected original file manifest')
    public = {name: sha for name, sha in manifest.items() if name != AZURE_CONFIG}
    mode, *args = sys.argv[1:]
    if mode == 'gate':
        verify_runs(release, 'frontend')
        verify_source(release, Path(args[0]))
    elif mode == 'backend-gate':
        token = os.environ.get('DUIT_BACKEND_CI_READ_TOKEN', '')
        require(token, 'Private backend Actions read credential missing')
        verify_runs(release, 'backend', token)
    elif mode == 'package':
        dist, staging = map(Path, args)
        package(dist, staging, manifest)
        expect_full_bundle(staging, public)
        print(f'PACKAGE PASS approved={len(manifest)} public={len(public)}')
    elif mode in ('preview', 'production'):
        publish(mode, release, Path(args[0]), public)
    else:
        raise SystemExit('Unknown mode')


if __name__ == '__main__':
    main()
