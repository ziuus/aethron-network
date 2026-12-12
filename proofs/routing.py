"""Probe access without persisting provider route content. Synthetic replay is separate."""
import json
import os
import urllib.error
import urllib.request
from datetime import datetime, timezone


def probe(opener, key=None):
    points = [{"location": {"latLng": {"latitude": lat, "longitude": lon}}}
              for lat, lon in [(8.52, 76.93), (8.55, 76.88)]]
    payload = dict(origin=points[0], destination=points[1], travelMode="DRIVE",
                   routingPreference="TRAFFIC_AWARE")
    headers = {"Content-Type": "application/json", "X-Goog-FieldMask": "routes.duration,routes.distanceMeters"}
    if key:
        headers["X-Goog-Api-Key"] = key
    request = urllib.request.Request("https://routes.googleapis.com/directions/v2:computeRoutes",
                                     data=json.dumps(payload).encode(), headers=headers)
    try:
        with opener(request, timeout=5) as response:
            route = json.load(response)["routes"][0]
            assert route["duration"].endswith("s") and route["distanceMeters"] >= 0
            return "google-routes", datetime.now(timezone.utc).isoformat(), "retrieved"
    except urllib.error.HTTPError as exc:
        return "unavailable", exc.code
    except (TimeoutError, OSError):
        return "unavailable", "transport"


def timeout(*args, **kwargs):
    raise TimeoutError


if __name__ == "__main__":
    print("traffic-aware request:", probe(urllib.request.urlopen, os.getenv("GOOGLE_MAPS_API_KEY")))
    assert probe(timeout) == ("unavailable", "transport")
    fixture = {"source": "synthetic-v1", "observed_second": 0, "duration_seconds": 1800}
    for simulated_now in (0, 60):
        print("fixture", fixture["source"], "age", simulated_now - fixture["observed_second"],
              "estimated arrival", simulated_now + fixture["duration_seconds"])
    print("timeout yields unavailable, no live ETA")
