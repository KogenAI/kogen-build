module continueReviewedBuild {
  // Abstract identities: 0 is the held base/tree pair; 1 is the new
  // destination and the clean replay of the reviewed delta there.
  type Run = { phase: str, destination: int, base: int, tree: int,
               passTree: int, reviewTree: int, checks: bool, acceptance: bool }
  var state: Run

  action init = state' = { phase: "held", destination: 0, base: 0, tree: 0,
                         passTree: 0, reviewTree: 0, checks: false, acceptance: false }
  action move = all {
    state.phase == "held",
    state' = { ...state, phase: "moved", destination: 1 },
  }
  action replay = all {
    state.phase == "moved",
    state' = { ...state, phase: "rebased", base: state.destination, tree: 1 },
  }
  action verify = {
    nondet green = oneOf(Set(true, false))
    all {
      state.phase == "rebased",
      state' = { ...state, phase: if (green) "green" else "red", passTree: state.tree,
                 checks: true, acceptance: true },
    }
  }
  action review = all {
    state.phase == "green",
    state' = { ...state, phase: "reviewed", reviewTree: state.tree },
  }
  action commit = all {
    state.phase == "reviewed",
    state.base == state.destination,
    state.passTree == state.tree,
    state.reviewTree == state.tree,
    state' = { ...state, phase: "landed" },
  }
  action step = any {
    move, replay, verify, review, commit,
    all { any { state.phase == "red", state.phase == "landed" }, state' = state },
  }
  val FreshLanding = state.phase != "landed" or and {
    state.base == state.destination,
    state.tree == 1,
    state.passTree == state.tree,
    state.reviewTree == state.tree,
    state.checks,
    state.acceptance,
  }
}
