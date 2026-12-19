import hashlib
import importlib.util
import pathlib
import tempfile
import unittest
from unittest.mock import patch

class PrepareTests(unittest.TestCase):
    def setUp(self):
        spec = importlib.util.spec_from_file_location('prepare', pathlib.Path(__file__).with_name('prepare.py'))
        self.prepare = importlib.util.module_from_spec(spec)
        # Import must not download models or write assets.
        with patch('urllib.request.urlopen', side_effect=AssertionError('import performed network I/O')):
            spec.loader.exec_module(self.prepare)

    def test_bad_download_preserves_existing_model(self):
        with tempfile.TemporaryDirectory() as folder:
            target = pathlib.Path(folder) / 'det.tar'
            target.write_bytes(b'existing')
            source = pathlib.Path(folder) / 'download'
            source.write_bytes(b'bad')
            expected = dict(file='det.tar', source=source.as_uri(), bytes=3, sha256=hashlib.sha256(b'good').hexdigest())
            with self.assertRaises(ValueError):
                self.prepare.ensure_model(expected, target)
            self.assertEqual(target.read_bytes(), b'existing')
            self.assertEqual(sorted(p.name for p in target.parent.iterdir()), ['det.tar', 'download'])

    def test_valid_download_and_cached_model(self):
        with tempfile.TemporaryDirectory() as folder:
            source = pathlib.Path(folder) / 'source'
            source.write_bytes(b'good')
            target = pathlib.Path(folder) / 'rec.tar'
            expected = dict(file='rec.tar', source=source.as_uri(), bytes=4, sha256=hashlib.sha256(b'good').hexdigest())
            self.prepare.ensure_model(expected, target)
            self.assertEqual(target.read_bytes(), b'good')
            with patch('urllib.request.urlopen', side_effect=AssertionError('valid cache downloaded again')):
                self.prepare.ensure_model(expected, target)

    def test_truncated_download_preserves_existing_model(self):
        with tempfile.TemporaryDirectory() as folder:
            source = pathlib.Path(folder) / 'source'
            source.write_bytes(b'x')
            target = pathlib.Path(folder) / 'det.tar'
            target.write_bytes(b'existing')
            expected = dict(file='det.tar', source=source.as_uri(), bytes=4, sha256=hashlib.sha256(b'x').hexdigest())
            with self.assertRaises(ValueError):
                self.prepare.ensure_model(expected, target)
            self.assertEqual(target.read_bytes(), b'existing')

if __name__ == '__main__':
    unittest.main()
