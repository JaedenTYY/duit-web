"""Local regression coverage for release gates. No provider credentials or network."""
from email.message import Message
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase, main
from unittest.mock import patch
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


if __name__ == '__main__':
    main()
