"""Zero-dependency alternative if Node isn't installed; loopback only."""
import http.server,socketserver,webbrowser,sys
from pathlib import Path
from functools import partial
class LocalFiles(http.server.SimpleHTTPRequestHandler):
    extensions_map={**http.server.SimpleHTTPRequestHandler.extensions_map,'.mjs':'text/javascript','.webp':'image/webp'}
    def log_message(self,*args):pass
    def list_directory(self,path):self.send_error(404);return None
with http.server.ThreadingHTTPServer(('127.0.0.1',0),partial(LocalFiles,directory=str(Path(__file__).resolve().parent))) as s:
    url='http://127.0.0.1:%s/'%s.server_port
    print('PILLOW EXPRESS - '+url,flush=True)
    print('Keep this window open; Ctrl+C to close.',flush=True)
    if '--no-open' not in sys.argv:webbrowser.open(url)
    try:s.serve_forever()
    except KeyboardInterrupt:pass
