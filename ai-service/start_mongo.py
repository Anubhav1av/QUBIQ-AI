import pathlib
import socket
import subprocess
import sys
import time


def is_port_open(port: int, host: str = "127.0.0.1") -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.settimeout(1.0)
        return sock.connect_ex((host, port)) == 0


def find_mongod_binary(root: pathlib.Path) -> pathlib.Path | None:
    candidates = [
        root / ".mongodb-bin" / "mongod.exe",
        root / "backend" / "node_modules" / ".cache" / "mongodb-memory-server" / "mongod-x64-win32-7.0.24.exe",
    ]
    for cand in candidates:
        if cand.exists():
            return cand
    return None


def main() -> None:
    if is_port_open(27017):
        print("[Mongo] MongoDB is already listening on port 27017.")
        return

    project_root = pathlib.Path(__file__).resolve().parent.parent
    mongod_bin = find_mongod_binary(project_root)
    if not mongod_bin:
        print("[Mongo] mongod binary not found. Install MongoDB Community Server or check .mongodb-bin.", file=sys.stderr)
        sys.exit(1)

    db_path = project_root / ".mongodb-data"
    db_path.mkdir(parents=True, exist_ok=True)
    print(f"[Mongo] Starting MongoDB at {db_path} on 127.0.0.1:27017...")

    proc = subprocess.Popen(
        [
            str(mongod_bin),
            "--dbpath",
            str(db_path),
            "--port",
            "27017",
            "--bind_ip",
            "127.0.0.1",
        ],
        stdout=sys.stdout,
        stderr=sys.stderr,
    )

    for _ in range(20):
        if is_port_open(27017):
            print("[Mongo] Listening at mongodb://127.0.0.1:27017/")
            break
        time.sleep(0.5)

    try:
        proc.wait()
    except KeyboardInterrupt:
        proc.terminate()
        proc.wait()


if __name__ == "__main__":
    main()
