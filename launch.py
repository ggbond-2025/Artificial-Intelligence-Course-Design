import os
from http.client import HTTPConnection, HTTPException
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import quote


host = "127.0.0.1"
port = 8000
page = Path("你画我猜.html")
path = "/" + quote(page.name)
url = f"http://{host}:{port}{path}"


def is_quickguess_running():
    connection = HTTPConnection(host, port, timeout=3)
    try:
        connection.request("GET", path)
        response = connection.getresponse()
        expected = page.read_bytes()
        return response.status == 200 and response.read(len(expected) + 1) == expected
    except (OSError, HTTPException):
        return False
    finally:
        connection.close()


if not page.is_file():
    raise SystemExit("找不到你画我猜.html，请将启动文件放在 QuickGuess 目录中。")

# Windows 下禁止两个服务同时占用同一个端口。
ThreadingHTTPServer.allow_reuse_address = False
try:
    server = ThreadingHTTPServer((host, port), SimpleHTTPRequestHandler)
except OSError as error:
    if not is_quickguess_running():
        raise SystemExit(f"无法启动画板，请检查 {port} 端口是否被其他程序占用。\n{error}")
    os.startfile(url)
else:
    with server:
        print("画板已启动。使用期间请保留此窗口，关闭窗口即可停止服务。")
        print(url)
        os.startfile(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
