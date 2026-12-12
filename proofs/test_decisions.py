"""Fixed proposals only. No optimizer or operational dispatch implementation."""
from dataclasses import dataclass, replace
from hashlib import sha256
import json
import random
import unittest
from unittest.mock import Mock


@dataclass(frozen=True)
class Proposal:
    quantities: tuple = (3, 4)
    slots: tuple = ((1, 2), (2, 3))
    usable: int = 4
    branch_time: int = 1
    preempt: bool = False
    on_time: bool = True
    feasible: bool = True  # supplied candidate claim, deliberately ignored


def verify(plan, intents):
    # Independent fixture facts: 10 available, exclusive dock, expiry 8,
    # evidence available at 1, due 5, authorized catch-up through 7.
    if min(plan.quantities) < 0 or sum(plan.quantities) > 10:
        return "stock"
    first, second = sorted(plan.slots)
    if first[1] > second[0]:
        return "dock"
    if plan.usable >= 8:
        return "expiry"
    if plan.branch_time < 1:
        return "evidence"
    if plan.preempt:
        return "authority"
    if plan.on_time != (plan.usable <= 5):
        return "credit"
    intents.append("fixture-only")
    return "valid"


class Validator(unittest.TestCase):
    def test_mutations(self):
        base = Proposal()
        cases = [(base, "valid"), (replace(base, usable=6, on_time=False), "valid"),
                 (replace(base, quantities=(8, 3)), "stock"),
                 (replace(base, slots=((1, 3), (2, 4))), "dock"),
                 (replace(base, usable=8), "expiry"), (replace(base, branch_time=0), "evidence"),
                 (replace(base, preempt=True), "authority"), (replace(base, usable=6), "credit")]
        for proposal, expected in cases:
            intents = []
            self.assertEqual(verify(proposal, intents), expected)
            self.assertEqual(len(intents), int(expected == "valid"))
            print("validator", expected, len(intents))


def replay(trace, send, replay_mode=True):
    remaining, claim, missed, coverage = 60, 60, 0, "complete"
    seen, history = set(), []
    for recorded, observed, identifier, kind, qty in sorted(trace):
        if identifier in seen:
            continue
        seen.add(identifier)
        if kind == "receipt":
            remaining -= qty
            claim -= qty
        elif kind == "failure":
            claim = 0
            if not replay_mode:
                send(remaining)
        elif kind == "due":
            missed = remaining
        elif kind == "missing-link":
            coverage = "insufficient"
        history.append((recorded, observed, kind, remaining, claim, missed, coverage))
    return history


class Replay(unittest.TestCase):
    def test_compound(self):
        delay = random.Random(15).randint(2, 4)
        trace = [(1, 1, 'a', 'receipt', 25), (2, 1, 'a', 'receipt', 25),
                 (3, 3, 'b', 'due', 0), (4, 4, 'c', 'failure', 0),
                 (5 + delay, 1, 'd', 'missing-link', 0)]
        expected = [(1, 1, 'receipt', 35, 35, 0, 'complete'),
                    (3, 3, 'due', 35, 35, 35, 'complete'),
                    (4, 4, 'failure', 35, 0, 35, 'complete'),
                    (5 + delay, 1, 'missing-link', 35, 0, 35, 'insufficient')]
        send = Mock()
        for hidden_loss in (0, 0, 10):
            simulation = dict(hidden_loss=hidden_loss, observations=list(trace))
            history = replay(simulation['observations'], send)
            self.assertEqual(history, expected)
            print("replay", sha256(json.dumps(history).encode()).hexdigest(), history[-1])
        send.assert_not_called()
