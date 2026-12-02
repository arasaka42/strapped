"""Writes NeuroKit2 reference values for the dsp/ tests.

Contract: builds synthetic RR series from a fixed seed, runs NeuroKit2 on them,
and writes test/fixtures/nk-reference.json. The JSON holds each series (integer
ms), NeuroKit2's version, and its results: MeanNN, SDNN and RMSSD from hrv_time,
lnRMSSD as the natural log of that RMSSD, mean HR as 60000 / MeanNN, DFA alpha1
from fractal_dfa with box sizes 4 to 16, and for the artifact series the
Kubios-method correction from signal_fixpeaks (the first and last passes'
artifact indices by type, and the corrected RR). Peaks are cumulative integer
ms from 0 at sampling_rate=1000.

Dev-time only, never imported by the app. Run from the repo root:
    python tools/nk-reference.py
with numpy, pandas and neurokit2 installed. Rerunning with the same NeuroKit2
version rewrites the same file.
"""

import json
import pathlib

import neurokit2 as nk
import numpy as np
from neurokit2.signal.signal_fixpeaks import _find_artifacts

OUT = pathlib.Path(__file__).resolve().parent.parent / "test" / "fixtures" / "nk-reference.json"
SCALES = np.arange(4, 17)


def rest_series(rng, n=320):
    # Mean 950 ms, AR(1) drift plus breathing modulation at about 0.25 Hz.
    rr = np.empty(n)
    drift = 0.0
    t = 0.0
    for i in range(n):
        drift = 0.9 * drift + rng.normal(0, 12)
        rr[i] = 950 + drift + 40 * np.sin(2 * np.pi * 0.25 * t / 1000) + rng.normal(0, 8)
        t += rr[i]
    return np.rint(rr).astype(int)


def exercise_series(rng, n=270):
    # Mean 430 ms (about 140 bpm), small, weakly correlated variability.
    rr = np.empty(n)
    drift = 0.0
    for i in range(n):
        drift = 0.3 * drift + rng.normal(0, 4)
        rr[i] = 430 + drift
    return np.rint(rr).astype(int)


def correlated_series(rng, n=300):
    # 1/f noise by spectral shaping: DFA alpha near 1, far from the 0.5 of a shuffle.
    freqs = np.fft.rfftfreq(n)
    amp = np.zeros_like(freqs)
    amp[1:] = 1 / np.sqrt(freqs[1:])
    phases = rng.uniform(0, 2 * np.pi, len(freqs))
    noise = np.fft.irfft(amp * np.exp(1j * phases), n)
    noise = noise / np.std(noise)
    return np.rint(800 + 50 * noise).astype(int)


def with_artifacts(rr):
    # One of each kind Lipponen and Tarvainen classify, well apart from each other.
    rr = list(rr)
    rr[40:41] = [rr[40] // 2, rr[40] - rr[40] // 2]  # extra beat: one interval split in two
    rr[100:102] = [rr[100] + rr[101]]  # missed beat: two intervals merged
    rr[160], rr[161] = int(rr[160] * 0.7), int(rr[161] * 1.3)  # ectopic: short then long
    rr[230] = int(rr[230] * 1.4)  # long interval on its own
    return np.array(rr, dtype=int)


def peaks_of(rr):
    return np.concatenate(([0], np.cumsum(rr))).astype(np.int64)


def metrics(rr):
    t = nk.hrv_time(peaks_of(rr), sampling_rate=1000)
    mean_nn = float(t["HRV_MeanNN"].iloc[0])
    rmssd = float(t["HRV_RMSSD"].iloc[0])
    alpha1, _ = nk.fractal_dfa(rr.astype(float), scale=SCALES)
    return {
        "meanNN": mean_nn,
        "sdnn": float(t["HRV_SDNN"].iloc[0]),
        "rmssd": rmssd,
        "lnRmssd": float(np.log(rmssd)),
        "meanHr": 60000 / mean_nn,
        "dfaAlpha1": float(alpha1),
    }


def fixpeaks_case(raw):
    info, clean = nk.signal_fixpeaks(peaks_of(raw), sampling_rate=1000, iterative=True, method="Kubios")
    clean_rr = np.diff(np.asarray(clean)).astype(int)
    first, _ = _find_artifacts(peaks_of(raw), sampling_rate=1000)
    kinds = ("ectopic", "missed", "extra", "longshort")
    return {
        "rr": raw.tolist(),
        "expected": {
            # NeuroKit2's indices count peaks: index i is the interval ending at peak i, so
            # RR index i - 1, which is what dsp/ reports. firstPass classifies the input series
            # (its private _find_artifacts, the first step of signal_fixpeaks); lastPass is the
            # last pass that corrected anything, which signal_fixpeaks returns.
            "firstPass": {k: [int(i) - 1 for i in first[k]] for k in kinds},
            "lastPass": {k: [int(i) - 1 for i in info[k]] for k in kinds},
            "rr": clean_rr.tolist(),
            "metrics": metrics(clean_rr),
        },
    }


def main():
    rng = np.random.default_rng(20261202)
    series = {
        "rest": rest_series(rng),
        "exercise": exercise_series(rng),
        "correlated": correlated_series(rng),
    }
    out = {"neurokit2": nk.__version__, "dfaScales": SCALES.tolist(), "series": {}}
    for name, rr in series.items():
        out["series"][name] = {"rr": rr.tolist(), "expected": metrics(rr)}

    # "planted" carries one artifact of each kind; "exercise" has none planted, but its
    # low variability makes the method flag beats over three passes.
    out["artifacts"] = {
        "planted": fixpeaks_case(with_artifacts(series["rest"])),
        "exercise": fixpeaks_case(series["exercise"]),
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(out, indent=1) + "\n")
    print(f"wrote {OUT} with neurokit2 {nk.__version__}")


if __name__ == "__main__":
    main()
