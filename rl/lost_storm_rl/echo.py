import json
import struct
import subprocess
from pathlib import Path

import torch
from torch import Tensor, nn

ROOT = Path(__file__).resolve().parents[2]


def samples(seed: int, count: int) -> tuple[str, Tensor, Tensor]:
    data = subprocess.check_output(
        ["node", "--experimental-strip-types", "tools/rl/echo-samples.ts", str(seed), str(count)],
        cwd=ROOT,
    )
    header, raw = data.split(b"\n", 1)
    layout = json.loads(header)
    rows = torch.frombuffer(bytearray(raw), dtype=torch.float32).reshape(count, -1)
    x, y = rows.split([layout["inputs"], layout["outputs"]], dim=1)
    return layout["fingerprint"], x, y


def train() -> None:
    torch.set_num_threads(2)
    torch.manual_seed(3704)
    fingerprint, x, y = samples(3704, 524288)
    _, test, expected = samples(9704, 32768)
    sizes = [x.size(1), 40, 24, y.size(1)]
    model = nn.Sequential(nn.Linear(sizes[0], 40), nn.Tanh(), nn.Linear(40, 24), nn.Tanh(), nn.Linear(24, sizes[-1]))
    optimizer = torch.optim.AdamW(model.parameters(), lr=0.005)
    for epoch in range(24):
        if epoch in (16, 21):
            optimizer.param_groups[0]["lr"] *= 0.25
        for batch in torch.randperm(len(x)).split(1024):
            loss = nn.functional.mse_loss(model(x[batch]), y[batch])
            optimizer.zero_grad()
            loss.backward()
            optimizer.step()
        with torch.no_grad():
            error = (model(test) - expected).abs().mean(0)
            print(epoch + 1, "held-out MAE", error.tolist(), flush=True)
    header = json.dumps(dict(format=1, fingerprint=fingerprint, sizes=sizes)).encode()
    out = ROOT / "public/models/rl/echo-policy.bin"
    with out.open("wb") as file:
        file.write(b"LSSH" + struct.pack("<I", len(header)) + header)
        for parameter in model.parameters():
            file.write(parameter.detach().numpy().astype("<f4").tobytes())


if __name__ == "__main__":
    train()
