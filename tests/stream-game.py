"""Exercise the actual nested launch without requiring a monitor, GPU or Wine."""
from contextlib import nullcontext
import importlib.util
import os
from pathlib import Path
import socket
import sys
import tempfile
import unittest
from unittest.mock import patch


script = Path(__file__).resolve().parents[1] / 'electron/stream-game.py'
sys.path.insert(0, str(script.parent))
import stream_display as displays
spec = importlib.util.spec_from_file_location('stream_game', script)
stream = importlib.util.module_from_spec(spec)
spec.loader.exec_module(stream)


class StreamGameTests(unittest.TestCase):
    def setUp(self):
        scratch = tempfile.TemporaryDirectory()
        self.addCleanup(scratch.cleanup)
        self.work = Path(scratch.name)
        self.report = self.work / 'result'
        self.inherited = {
            'DISPLAY': ':12',
            'XDG_RUNTIME_DIR': str(self.work),
            'WAYLAND_DISPLAY': 'wayland-0',
            'WAYLAND_SOCKET': '17',
            'SWAYSOCK': '/host/desktop.sock',
            'I3SOCK': '/host/desktop.sock',
            'GAMESCOPE_WAYLAND_DISPLAY': 'gamescope-3',
            'ENABLE_GAMESCOPE_WSI': '1',
            'DISABLE_GAMESCOPE_WSI': '0',
            'VK_INSTANCE_LAYERS': 'unrelated-layer',
            'SDL_GAMECONTROLLERCONFIG': 'test-gamepad',
            'SDL_JOYSTICK_DISABLE_UDEV': '0',
            'SDL_VIDEODRIVER': 'x11',
        }
        self.endpoints = ['wayland-8', ':13', str(self.work / 'ipc.sock')]
        self.geometry = 'Absolute upper-left X: 2560\nAbsolute upper-left Y: 0\nWidth: 1920\nHeight: 1080'
        self.enterContext(patch.dict(os.environ, self.inherited, clear=True))

    def screen(self):
        with patch.object(displays, 'verify_socket'):
            return displays.GameDisplay(self.work, 456, self.endpoints, ':0')

    def test_both_displays_are_private_even_when_a_launcher_disables_one(self):
        check_env = """
import os
assert os.environ['DISPLAY'] == ':13'
assert os.environ['DISABLE_GAMESCOPE_WSI'] == '1'
assert os.environ['VK_INSTANCE_LAYERS'] == 'unrelated-layer'
assert os.environ['SDL_GAMECONTROLLERCONFIG'] == 'test-gamepad'
assert os.environ['SDL_JOYSTICK_DISABLE_UDEV'] == '1'
for key in ('ENABLE_GAMESCOPE_WSI', 'GAMESCOPE_WAYLAND_DISPLAY', 'WAYLAND_SOCKET',
            'SWAYSOCK', 'I3SOCK', 'SDL_VIDEODRIVER', 'WLR_BACKENDS', 'WINERIFT_ENDPOINTS'):
    assert key not in os.environ, key
del os.environ['DISPLAY']
assert (os.environ.get('WAYLAND_DISPLAY') or 'wayland-0') == 'wayland-8'
"""
        screen = self.screen()
        with patch.object(stream, 'output', side_effect=['42', self.geometry] * 2), \
                patch.object(screen, 'ready', return_value=True), \
                patch.object(stream, 'verify_x11') as verify, \
                patch.object(stream, 'sunshine_pad_ready', return_value=True), \
                patch.object(stream, 'private_display', return_value=nullcontext(screen)), \
                patch.object(stream, 'target', return_value=(2560, 0, 1920, 1080)):
            result = stream.nested([':0', '345', str(self.report), sys.executable, '-c', check_env])
            verify.assert_called_once_with(':12', '345')
            self.assertEqual(result, 0)
            self.assertEqual(self.report.read_text(), '0')
            self.assertEqual(dict(os.environ), self.inherited)

    def test_refuses_to_launch_on_desktop_display(self):
        with patch.dict(os.environ, {'DISPLAY': ':0'}), patch.object(stream.subprocess, 'Popen') as run:
            with self.assertRaises(RuntimeError):
                stream.nested([':0', '345', 'unused', 'game'])
            run.assert_not_called()

    def test_wrong_display_or_missing_compositor_never_runs_game(self):
        with patch.object(stream, 'verify_x11'), patch.object(stream, 'run_game') as run, \
                patch.object(stream, 'sunshine_pad_ready', return_value=True), \
                patch.object(stream, 'output', side_effect=['42', self.geometry] * 2 +
                             ['42', self.geometry.replace('2560', '0')]), \
                patch.object(stream, 'target', return_value=(2560, 0, 1920, 1080)):
            with patch.object(stream, 'private_display', side_effect=RuntimeError('no display')):
                with self.assertRaisesRegex(RuntimeError, 'no display'):
                    stream.nested([':0', '345', str(self.report), 'game'])
            with patch.object(stream, 'private_display', return_value=nullcontext(self.screen())):
                with self.assertRaisesRegex(RuntimeError, 'DP-1'):
                    stream.nested([':0', '345', str(self.report), 'game'])
            run.assert_not_called()
            self.assertFalse(self.report.exists())

    def test_waits_for_readable_sunshine_gamepad_and_ignores_mouse(self):
        dev = self.work / 'js1/device'
        dev.mkdir(parents=True)
        (dev / 'event30').mkdir()
        (dev / 'name').write_text('Sunshine X-Box One (virtual) pad\n')
        self.assertFalse(stream.sunshine_pad_ready(self.work, self.work))
        (self.work / 'event30').touch()
        self.assertTrue(stream.sunshine_pad_ready(self.work, self.work))
        (dev / 'name').write_text('Mouse passthrough (absolute)\n')
        self.assertFalse(stream.sunshine_pad_ready(self.work, self.work))
        (dev / 'name').unlink()
        self.assertFalse(stream.sunshine_pad_ready(self.work, self.work))

    def test_pad_can_arrive_after_video_or_be_absent(self):
        with patch.object(stream, 'sunshine_pad_ready', side_effect=[False, True]), \
                patch.object(stream.time, 'sleep') as sleep:
            stream.wait_for_pad()
            sleep.assert_called_once()
        with patch.object(stream, 'sunshine_pad_ready', return_value=False), \
                patch.object(stream.time, 'monotonic', side_effect=[0, 1, 3]), \
                patch.object(stream.time, 'sleep') as sleep:
            stream.wait_for_pad()
            sleep.assert_called_once()

    def test_checks_real_socket_owner_and_rejects_stale_display(self):
        with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as server:
            name = str(self.work / 'wayland-0')
            server.bind(name)
            server.listen()
            displays.verify_socket(name, os.getpid())
            with self.assertRaises(RuntimeError):
                displays.verify_socket(name, os.getpid() + 1)
            with self.assertRaises(RuntimeError):
                displays.GameDisplay(self.work, os.getpid() + 1, ['wayland-0', *self.endpoints[1:]], ':0')

    def test_rejects_host_x_parent_x_network_or_malformed_endpoints(self):
        with patch.object(displays, 'verify_socket'):
            for index, value in [(0, ''), (0, '../wayland-0'), (1, ':0'), (1, ':12'),
                                 (1, 'localhost:10'), (2, '/tmp/host.sock')]:
                names = self.endpoints.copy()
                names[index] = value
                with self.subTest(value=value), self.assertRaises(RuntimeError):
                    displays.GameDisplay(self.work, 456, names, ':0')

    def test_compositor_has_a_single_private_output_and_is_reaped_on_error(self):
        output = dict(name='X11-1', active=True, rect=dict(x=0, y=0, width=1920, height=1080))
        screen = self.screen()
        for values, ready in [([], False), ([output, output], False), ([output], True),
                              ([dict(output, active=False)], False), ([dict(output, rect={})], False)]:
            with patch.object(screen, 'message', return_value=values):
                self.assertEqual(screen.ready(), ready)
        with patch.object(displays, 'runtime', return_value=self.work), \
                patch.object(displays.subprocess, 'Popen') as spawn, \
                patch.object(displays.time, 'monotonic', side_effect=[0, 1, 6]), \
                patch.object(displays.time, 'sleep'):
            child = spawn.return_value
            child.poll.return_value = None
            with self.assertRaisesRegex(RuntimeError, '1920x1080'):
                with displays.private_display(self.work, ':0'):
                    self.fail('Display started without endpoints')
            env = spawn.call_args.kwargs['env']
            self.assertEqual(env['WLR_BACKENDS'], 'x11')
            self.assertEqual(env['DISPLAY'], ':12')
            self.assertNotIn('WAYLAND_DISPLAY', env)
            child.terminate.assert_called_once()
            child.wait.assert_called_once()

    def test_close_is_limited_to_focused_private_wayland_window(self):
        screen = self.screen()
        node = dict(id=77, shell='xdg_shell', focused=True)
        tree = dict(nodes=[dict(id=76, shell='xdg_shell')], floating_nodes=[node])
        with patch.object(screen, 'message', side_effect=[tree, [{'success': True}]]) as send:
            self.assertTrue(stream.close_window(screen))
            send.assert_called_with('[con_id=77] kill')
        with patch.object(screen, 'message', return_value={}) as send:
            self.assertFalse(stream.close_window(screen))
            self.assertFalse(screen.close_wayland(dict(node, shell='xwayland')))
            send.assert_called_once_with('-t', 'get_tree')

    def test_only_an_explicit_close_command_marks_the_private_session(self):
        marker = self.work / 'close'
        for value in (b'', b'x', b'q'):
            with patch.object(stream.os, 'read', return_value=value) as read:
                stream.listen_for_close(marker)
                read.assert_called_once_with(0, 1)
            self.assertEqual(marker.exists(), value == b'q')

    def test_unresponsive_window_does_not_end_the_game_or_send_repeated_requests(self):
        (self.work / 'close').touch()
        screen = self.screen()
        for error in (None, ImportError('optional python3-xlib unavailable')):
            with patch.object(stream, 'close_window', return_value=False, side_effect=error) as close:
                status = stream.run_game([sys.executable, '-c', 'import time;time.sleep(.08);exit(7)'],
                                         self.report, screen)
                self.assertEqual(status, 7)
                close.assert_called_once_with(screen)


if __name__ == '__main__':
    unittest.main()
