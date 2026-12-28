"""Swing Analyzer API + app server.

The phone app (web/) only talks to the /api endpoints. The analysis engine (swing/, analyze.py,
checkin.py) sits behind them, so engine fixes never require app changes. The endpoints live in
routes/ (one module per area); this file wires them together, serves the built app from
web/dist, and starts http on :5050 plus https on :5443 (phones only allow the camera on https).

Run:  bash app.sh
"""

import mimetypes
import os
import subprocess
import sys

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

ROOT = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, ROOT)
mimetypes.add_type("application/wasm", ".wasm")  # MediaPipe runtime for the live check

from routes import drills, models, progress, sessions, uploads  # noqa: E402
from routes import range as range_routes  # noqa: E402

app = FastAPI(title="Swing Analyzer")
for r in (sessions, uploads, drills, range_routes, progress, models):
    app.include_router(r.router)


# ---- the app itself (built React files). Registered last: unknown paths fall back to index.html.
DIST = os.path.join(ROOT, "web", "dist")
if os.path.isdir(DIST):
    app.mount("/assets", StaticFiles(directory=os.path.join(DIST, "assets")), name="assets")

    @app.get("/{path:path}")
    def spa(path: str):
        """Serve a built file, or index.html for any app route (the app routes with #/ itself)."""
        if path.startswith("api/"):  # a mistyped API call should fail, not return the app
            raise HTTPException(404)
        p = os.path.join(DIST, path)
        if path and os.path.isfile(p) and os.path.realpath(p).startswith(os.path.realpath(DIST)):
            return FileResponse(p)
        # index.html names the current hashed bundles: never let the phone keep an old copy
        return FileResponse(os.path.join(DIST, "index.html"), headers={"Cache-Control": "no-cache"})
else:

    @app.get("/")
    def no_app():
        """Shown when web/dist is missing: the app hasn't been built."""
        return JSONResponse({"error": "App not built. Run: cd web && npm install && npm run build"}, 503)


def local_ip():
    """This computer's address on the Wi-Fi, for the phone link (None if offline)."""
    import socket

    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except OSError:
        return None


def ensure_cert(ip):
    """Self-signed certificate for this computer's Wi-Fi address. Phones only allow the camera
    on https pages, and the live check needs the camera. Regenerated when the address changes."""
    d = os.path.join(ROOT, "certs")
    os.makedirs(d, exist_ok=True)
    cert, key = os.path.join(d, f"{ip}.pem"), os.path.join(d, f"{ip}-key.pem")
    if os.path.exists(cert) and os.path.exists(key):
        return cert, key
    cfg = os.path.join(d, "openssl.cnf")
    open(cfg, "w").write(f"""[req]
distinguished_name = dn
x509_extensions = ext
prompt = no
[dn]
CN = Swing Analyzer
[ext]
subjectAltName = IP:{ip}, IP:127.0.0.1, DNS:localhost
basicConstraints = critical, CA:FALSE
keyUsage = critical, digitalSignature, keyEncipherment
extendedKeyUsage = serverAuth
""")
    r = subprocess.run(
        [
            "openssl",
            "req",
            "-x509",
            "-newkey",
            "rsa:2048",
            "-nodes",
            "-days",
            "825",
            "-keyout",
            key,
            "-out",
            cert,
            "-config",
            cfg,
        ],
        capture_output=True,
        text=True,
    )
    return (cert, key) if r.returncode == 0 else (None, None)


if __name__ == "__main__":
    import asyncio

    import uvicorn

    port = int(os.environ.get("PORT", 5050))
    sport = int(os.environ.get("HTTPS_PORT", 5443))
    ip = local_ip()
    servers = [uvicorn.Server(uvicorn.Config(app, host="0.0.0.0", port=port, log_level="warning"))]
    print(f"Swing Analyzer is running.\n  On this computer:  http://localhost:{port}")
    cert, key = ensure_cert(ip) if ip else (None, None)
    if cert:
        servers.append(
            uvicorn.Server(
                uvicorn.Config(
                    app, host="0.0.0.0", port=sport, log_level="warning", ssl_certfile=cert, ssl_keyfile=key
                )
            )
        )
        print(f"  On your phone (same Wi-Fi):  https://{ip}:{sport}")
        print(
            "  Safari will warn that the connection isn't private: tap Show Details, then visit this website."
        )
        print(
            "  (The warning is because the certificate is made by your own computer. The camera needs https.)"
        )
    elif ip:
        print(
            f"  On your phone (same Wi-Fi):  http://{ip}:{port}   (live camera check unavailable: no https)"
        )

    async def main():
        """Run the http and https servers together."""
        await asyncio.gather(*(s.serve() for s in servers))

    asyncio.run(main())
