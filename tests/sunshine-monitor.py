"""Reproduce the two calls from a Wi-Fi request without connecting to GNOME."""
import importlib.util
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch


script = Path(__file__).resolve().parents[1] / 'scripts/sunshine-monitor.py'
spec = importlib.util.spec_from_file_location('monitor', script)
monitor = importlib.util.module_from_spec(spec)
spec.loader.exec_module(monitor)


class MonitorTests(unittest.TestCase):
    def setUp(self):
        self.active = False
        self.changes = []
        scratch = tempfile.TemporaryDirectory()
        self.addCleanup(scratch.cleanup)
        self.marker = Path(scratch.name) / 'winerift-virtual-display'
        self.config = Path(scratch.name)/'.var/app/dev.lizardbyte.app.Sunshine/config/sunshine/sunshine.conf'
        self.config.parent.mkdir(parents=True)
        self.config.write_text('output_name = DP-1\n')
        for mock in (patch.dict(os.environ, XDG_RUNTIME_DIR=scratch.name, HOME=scratch.name, INVOCATION_ID='a'*32),
                     patch.object(monitor, 'command', self.command),
                     patch.object(monitor, 'layout', lambda: ('2560x1440@199.998', 2560, self.active))):
            mock.start()
            self.addCleanup(mock.stop)

    def command(self, *args):
        self.assertEqual(args[:2], ('/usr/bin/gdctl', 'set'))
        if '--verify' not in args:
            self.active = 'DP-1' in args
            self.changes.append(self.active)

    def invoke(self, action, caller=515):
        with patch.object(os, 'getppid', return_value=caller):
            monitor.configure(action)

    def test_disconnect_before_moonlight_starts(self):
        self.invoke('prepare')
        self.invoke('cancel', caller=800)
        self.assertTrue(self.active)
        self.invoke('cancel')
        self.invoke('cancel')
        self.assertEqual(self.changes, [True, False])
        self.assertFalse(self.marker.exists())

    def test_sunshine_has_already_started(self):
        self.invoke('prepare')
        self.invoke('prepare', caller=811)
        self.invoke('cancel')
        self.invoke('cancel', caller=811)
        self.assertTrue(self.active)
        self.invoke('restore', caller=900)
        self.assertEqual(self.changes, [True, False])

    def test_display_owned_by_user(self):
        self.active = True
        self.invoke('startup')
        self.invoke('startup-ready')
        self.invoke('prepare')
        self.invoke('cancel')
        self.invoke('restore')
        self.assertEqual(self.changes, [])
        self.assertFalse(self.marker.exists())

    def test_service_releases_its_screen_only_after_initial_probe(self):
        self.invoke('startup')
        self.assertTrue(self.active)
        with patch.object(monitor, 'current_app', side_effect=[None, '0']), \
                patch.object(monitor.time, 'sleep') as pause:
            self.invoke('startup-ready')
            pause.assert_called_once()
        self.invoke('startup-stop')
        self.assertEqual(self.changes, [True, False])
        self.assertFalse(self.marker.exists())

    def test_play_request_takes_ownership_before_startup_finishes(self):
        self.invoke('startup')
        self.invoke('prepare')
        self.invoke('startup-ready')
        self.invoke('startup-stop')
        self.assertTrue(self.active)
        self.invoke('cancel')
        self.assertFalse(self.active)

    def test_active_stream_is_not_interrupted_by_startup_cleanup(self):
        self.invoke('startup')
        with patch.object(monitor, 'current_app', return_value='123'):
            self.invoke('startup-ready')
        self.assertTrue(self.active)
        self.invoke('prepare')
        self.invoke('prepare', caller=600)
        self.invoke('startup-stop')
        self.invoke('cancel')
        self.assertTrue(self.active)
        self.invoke('restore')
        self.assertEqual(self.changes, [True, False])

    def test_other_service_instances_and_other_outputs_are_ignored(self):
        self.invoke('startup')
        with patch.dict(os.environ, INVOCATION_ID='b'*32):
            self.invoke('startup-stop')
            self.invoke('startup-ready')
        self.assertTrue(self.active)
        self.invoke('startup-stop')
        self.config.write_text('output_name = DP-3\n')
        self.invoke('startup')
        self.assertEqual(self.changes, [True, False])


if __name__ == '__main__':
    unittest.main()
