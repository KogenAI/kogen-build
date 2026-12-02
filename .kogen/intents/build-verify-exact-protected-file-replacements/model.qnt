module exactTransition {
  // Each edit yields a distinct candidate; original membership is fixed.
  var state: {marked: bool, bound: bool, bytes: str, guardOK: bool, tree: int, verified: int, reviewed: int, landed: bool}
  action init = {
    nondet m = Set(true, false).oneOf()
    state' = {marked: m, bound: true, bytes: "original", guardOK: true, tree: 0, verified: -1, reviewed: -1, landed: false}
  }
  val valid = state.bound and state.guardOK and (state.bytes == (if (state.marked) "approved" else "original"))
  action edit = {
    nondet bytes = Set("original", "approved", "other").oneOf()
    nondet guard = Set(true, false).oneOf()
    nondet bound = Set(true, false).oneOf()
    state' = { ...state, bytes: bytes, guardOK: guard, bound: bound, tree: state.tree + 1 }
  }
  action verify = {
    nondet checksPass = Set(true, false).oneOf()
    state' = { ...state, verified: if (valid and checksPass) state.tree else -1, reviewed: -1 }
  }
  action review = all {state.verified == state.tree, state' = { ...state, reviewed: state.tree }}
  action sign = all {valid, state.verified == state.tree, state.reviewed == state.tree, state' = { ...state, landed: true }}
  action step = if (state.landed) state' = state else any {edit, verify, review, sign}
  val ExactLanding = not(state.landed) or (valid and state.verified == state.tree and state.reviewed == state.tree)
}
