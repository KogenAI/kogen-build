module rebase_instead_of_baseline_changed {
  type Phase = Building | Moved | Rebased | Checked | Landed | Conflict
  var phase: Phase
  var candidate: bool
  var fresh: bool
  action init = all { phase' = Building, candidate' = true, fresh' = false }
  action move = all { phase == Building, phase' = Moved, candidate' = candidate, fresh' = false }
  action rebase = all { phase == Moved, phase' = Rebased, candidate' = candidate, fresh' = false }
  action conflict = all { phase == Moved, phase' = Conflict, candidate' = candidate, fresh' = false }
  action check = all { phase == Rebased, phase' = Checked, candidate' = candidate, fresh' = true }
  action land = all { phase == Checked, phase' = Landed, candidate' = candidate, fresh' = fresh }
  action stay = all { phase.in(Set(Landed, Conflict)), phase' = phase, candidate' = candidate, fresh' = fresh }
  action step = any { move, rebase, conflict, check, land, stay }
  val CandidatePreserved = candidate
  val LandingChecked = phase == Landed implies fresh
}
