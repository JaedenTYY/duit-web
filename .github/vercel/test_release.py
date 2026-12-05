"""Local regression coverage for release gates. No provider credentials or network."""
from email.message import Message
from pathlib import Path
import os
from tempfile import TemporaryDirectory
from unittest import TestCase, main
from unittest.mock import Mock, patch
import json

import release


class ReleaseTest(TestCase):
    def test_failed_or_wrong_commit_checks_stop(self):
        pins = {'frontend': 'approved', 'runs': {'duit-web': {'123': 'ci'}}}
        run = dict(head_sha='approved', head_branch='deploy-azure-production', event='push',
                   status='completed', conclusion='success', path='.github/workflows/ci.yml')
        with patch.object(release, 'read_json', return_value=run):
            release.verify_runs(pins, 'frontend')
            for key, bad in [('head_sha', 'other'), ('conclusion', 'failure')]:
                with self.subTest(key=key), patch.dict(run, {key: bad}), self.assertRaises(SystemExit):
                    release.verify_runs(pins, 'frontend')

    def test_package_excludes_only_azure_config_and_rejects_mutated_bytes(self):
        with TemporaryDirectory() as scratch:
            dist = Path(scratch) / 'dist'
            dist.mkdir()
            for filename in ('index.html', release.AZURE_CONFIG):
                (dist / filename).write_bytes(filename.encode())
            manifest = {p.name: release.digest(p.read_bytes()) for p in dist.iterdir()}
            target = Path(scratch) / 'prebuilt'
            release.package(dist, target, manifest)
            release.expect_full_bundle(target, {'index.html': manifest['index.html']})
            (dist / 'index.html').write_bytes(b'changed')
            with self.assertRaises(SystemExit):
                release.package(dist, Path(scratch) / 'second', manifest)

    def test_preview_rejects_public_content_wrong_hash_and_false_404(self):
        origin = 'https://preview.example.test'
        manifest = {'index.html': release.digest(b'app')}
        headers = Message()
        headers['Content-Type'] = 'text/html'
        config = json.loads((release.HERE / 'output-config.json').read_bytes())
        for name, val in config['routes'][0]['headers'].items():
            headers[name] = val

        def response(url, access=None):
            if not access:
                return 401, headers, b''
            if url.removeprefix(origin) in ('/', '/index.html', '/login', '/dashboard'):
                return 200, headers, b'app'
            return 404, headers, b''

        with patch.object(release, 'request', side_effect=response):
            release.verify_host(origin, manifest, {'authentication': 'synthetic'}, True)
        for url, access, wrong in [('/', None, (200, headers, b'app')),
                                   ('/index.html', True, (200, headers, b'other')),
                                   ('/missing.css', True, (200, headers, b'app'))]:
            def bad_response(actual, authenticated=None):
                if actual == origin + url and bool(authenticated) == bool(access):
                    return wrong
                return response(actual, authenticated)
            with self.subTest(url=url), patch.object(release, 'request', side_effect=bad_response), self.assertRaises(SystemExit):
                release.verify_host(origin, manifest, {'authentication': 'synthetic'}, True)


    def test_first_production_uses_verified_azure_fallback_without_a_prior_vercel_alias(self):
        origin = 'https://app.duit-now.my'
        inspect = Mock(side_effect=AssertionError('bootstrap must not require a previous Vercel deployment'))
        with patch.dict(os.environ, {'DUIT_VERCEL_PRODUCTION_ROUTE': 'azure-bootstrap',
                                     'DUIT_VERCEL_PRODUCTION_ALIAS': 'duit-web-nu.vercel.app'}, clear=True), \
                patch.object(release, 'verify_azure_landing') as verify:
            target, recovery = release.production_route(origin, inspect)
            self.assertEqual(target, 'https://duit-web-nu.vercel.app')
            self.assertEqual(recovery, f'DNS rollback {release.AZURE_LANDING_CNAME}')
            verify.assert_called_once_with(origin)
            inspect.assert_not_called()
            with patch.dict(os.environ, {'DUIT_VERCEL_ROLLBACK_ID': 'dpl_old'}), self.assertRaises(SystemExit):
                release.production_route(origin, inspect)

    def test_first_production_rejects_unverified_azure_fallback(self):
        origin = 'https://app.duit-now.my'
        with patch.object(release, 'verify_cname') as verify, \
                patch.object(release, 'request', return_value=(200, {}, b'wrong landing page')), \
                self.assertRaises(SystemExit):
            release.verify_azure_landing(origin)
        verify.assert_called_once_with(origin, release.AZURE_LANDING_CNAME)

    def test_steady_production_requires_recorded_deployment_at_current_alias(self):
        origin = 'https://app.duit-now.my'
        previous = {'id': 'dpl_recorded', 'target': 'production', 'aliasAssigned': True}
        with patch.dict(os.environ, {'DUIT_VERCEL_PRODUCTION_ROUTE': 'vercel-steady',
                                     'DUIT_VERCEL_ROLLBACK_ID': 'dpl_recorded',
                                     'DUIT_VERCEL_CNAME': 'project.vercel-dns-017.com.'}, clear=True), \
                patch.object(release, 'verify_cname') as verify, \
                patch.object(release, 'request', return_value=(200, {}, b'')):
            inspect = Mock(side_effect=[previous, {'id': 'dpl_other'}])
            with self.assertRaises(SystemExit):
                release.production_route(origin, inspect)
            inspect = Mock(side_effect=[previous, previous])
            self.assertEqual(release.production_route(origin, inspect),
                             (origin, 'Vercel Instant Rollback dpl_recorded'))
            verify.assert_called_with(origin, 'project.vercel-dns-017.com')

if __name__ == '__main__':
    main()
