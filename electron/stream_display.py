"""Give every streamed launcher a private Wayland and X11 display on the same output."""
from contextlib import contextmanager
import json
import os
from pathlib import Path
import re
import socket
import struct
import subprocess
import time


# Gamescope's native Wayland server lacks wl_subcompositor on this host. Wine needs it.
# Use its nested X display as the only output of a minimal Sway instance. No desktop
# config, shortcuts, app commands or game paths are interpolated into this file.
CONFIG = r"""swaybg_command -
xwayland force
output X11-1 mode --custom 1920x1080
default_border none
default_floating_border none
focus_follows_mouse no
seat * hide_cursor 2500
exec sh -c 'printf "%s\n" "$WAYLAND_DISPLAY" "$DISPLAY" "$SWAYSOCK" > "$WINERIFT_ENDPOINTS"'
"""


def runtime():
    for directory in (Path('/usr/bin'), Path.home() / '.local/lib/winerift/sway'):
        if all(os.access(directory / name, os.X_OK) for name in ('sway', 'swaymsg')):
            return directory
    raise RuntimeError('Brak Sway. Uruchom scripts/install-stream-runtime.sh na PC.')


def verify_socket(path, pid):
    # A display number can be reused by the host or by another streaming session.
    with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as client:
        client.settimeout(1)
        client.connect(str(path))
        peer, uid, _ = struct.unpack('3i', client.getsockopt(socket.SOL_SOCKET, socket.SO_PEERCRED, 12))
    if peer != int(pid) or uid != os.getuid():
        raise RuntimeError('Gniazdo ekranu nie należy do tej transmisji.')


def verify_x11(display, pid):
    if not re.fullmatch(r':[0-9]+', display):
        raise RuntimeError('Brak lokalnego serwera X dla gry.')
    verify_socket('/tmp/.X11-unix/X' + display[1:], pid)


def environment():
    env = os.environ.copy()
    # These are control channels for the desktop or Gamescope, never for the game.
    # In particular, the optional Vulkan layer cannot reach Gamescope inside Firejail.
    for key in ('WAYLAND_SOCKET', 'WAYLAND_DISPLAY', 'GAMESCOPE_WAYLAND_DISPLAY',
                'ENABLE_GAMESCOPE_WSI', 'SWAYSOCK', 'I3SOCK'):
        env.pop(key, None)
    env['DISABLE_GAMESCOPE_WSI'] = '1'
    return env


class GameDisplay:
    def __init__(self, directory, pid, endpoints, outer):
        self.client = directory / 'swaymsg'
        self.pid = pid
        wayland, x11, self.ipc = endpoints
        self.env = environment()
        base = Path(self.env.get('XDG_RUNTIME_DIR', ''))
        if (not base.is_absolute() or not re.fullmatch(r'wayland-[0-9]+', wayland)
                or x11 in (outer, self.env['DISPLAY']) or Path(self.ipc).parent != base):
            raise RuntimeError('Nieprawidłowe ekrany transmisji.')
        verify_socket(base / wayland, pid)
        verify_x11(x11, pid)
        # Both protocols must be set: some scripts unset DISPLAY and default to wayland-0.
        self.env.update(WAYLAND_DISPLAY=wayland, DISPLAY=x11)
        self.env.pop('SDL_VIDEODRIVER', None)  # x11 was forced only for the outer SDL window.
        # In a Firejail network namespace udev hotplug events never reach Wine's
        # SDL bus. Watch /dev/input directly, including after a Moonlight resume.
        self.env['SDL_JOYSTICK_DISABLE_UDEV'] = '1'

    def message(self, *args):
        verify_socket(self.ipc, self.pid)
        return json.loads(subprocess.check_output(
            [self.client, '-s', self.ipc, '-r', *args], timeout=2))

    def ready(self):
        outputs = self.message('-t', 'get_outputs')
        return (len(outputs) == 1 and outputs[0]['name'] == 'X11-1' and outputs[0]['active']
                and outputs[0]['rect'] == dict(x=0, y=0, width=1920, height=1080))

    def focused(self):
        nodes = [self.message('-t', 'get_tree')]
        while nodes:
            node = nodes.pop()
            if node.get('focused') and node.get('shell'):
                return node
            nodes.extend(node.get('nodes', []))
            nodes.extend(node.get('floating_nodes', []))
        return None

    def close_wayland(self, node):
        # For xdg_shell Sway sends xdg_toplevel.close. Never use kill for X11:
        # a client without WM_DELETE_WINDOW could otherwise be forcibly disconnected.
        if node.get('shell') != 'xdg_shell':
            return False
        response = self.message(f'[con_id={int(node["id"])}] kill')
        return bool(response and response[0].get('success'))


@contextmanager
def private_display(work, outer):
    directory = runtime()
    config, endpoints = work / 'sway.conf', work / 'endpoints'
    config.write_text(CONFIG)
    env = environment()
    env.update(WLR_BACKENDS='x11', WLR_X11_OUTPUTS='1', WINERIFT_ENDPOINTS=str(endpoints))
    compositor = subprocess.Popen([directory / 'sway', '--unsupported-gpu', '-c', config], env=env)
    try:
        deadline = time.monotonic() + 5
        display = None
        while time.monotonic() < deadline:
            if compositor.poll() is not None:
                raise RuntimeError(f'Sway zakończył pracę przed startem gry ({compositor.returncode}).')
            if display is None and endpoints.is_file():
                values = endpoints.read_text().splitlines()
                if len(values) == 3:
                    display = GameDisplay(directory, compositor.pid, values, outer)
            if display and display.ready():
                yield display
                return
            time.sleep(.05)
        raise RuntimeError('Brak prywatnego ekranu Wayland i X11 1920x1080. Przerwano start gry.')
    finally:
        if compositor.poll() is None:
            compositor.terminate()
            try:
                compositor.wait(timeout=2)
            except subprocess.TimeoutExpired:
                compositor.kill()
                compositor.wait()
