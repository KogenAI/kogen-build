module ReviewRepair {
  var phase: str
  var tree: int
  var verified: int
  var verdict: int
  var repair: int
  var owned: bool
  var landed: int

  action init = all { phase' = "review", tree' = 0, verified' = 0,
    verdict' = -1, repair' = 0, owned' = true, landed' = -1 }

  action step = all {
    any {
      all { phase == "review", tree' = tree + 1, repair' = tree + 1, phase' = "edited", owned' = owned, verified' = verified, verdict' = verdict, landed' = landed },
      all { phase == "edited", phase' = "needsVerify", tree' = tree, repair' = repair, owned' = owned, verified' = verified, verdict' = verdict, landed' = landed },
      all { phase == "edited", phase' = "checkpoint", tree' = tree, repair' = repair, owned' = owned, verified' = verified, verdict' = verdict, landed' = landed },
      all { phase == "checkpoint", phase' = "needsVerify", tree' = tree, repair' = repair, owned' = owned, verified' = verified, verdict' = verdict, landed' = landed },
      all { phase.in(Set("checkpoint", "needsVerify")), phase' = "refused", tree' = tree + 1, repair' = repair, owned' = false, verified' = verified, verdict' = verdict, landed' = landed },
      all { phase == "needsVerify", owned, phase' = "review", tree' = tree, repair' = repair, owned' = owned, verified' = tree, verdict' = verdict, landed' = landed },
      all { phase == "review", owned, verified == tree, phase' = "approved", verdict' = tree, tree' = tree, repair' = repair, owned' = owned, verified' = verified, landed' = landed },
      all { phase == "approved", phase' = "landed", landed' = tree, tree' = tree, repair' = repair, owned' = owned, verified' = verified, verdict' = verdict },
      all { phase == "review", phase' = "blocked", tree' = tree, repair' = repair, owned' = owned, verified' = verified, verdict' = verdict, landed' = landed },
      all { phase' = phase, tree' = tree, repair' = repair, owned' = owned, verified' = verified, verdict' = verdict, landed' = landed }
    }
  }
  val KeepOwnedRepair = owned implies (tree == repair)
  val ReviewVerifiedTree = (phase == "review") implies (owned and tree == verified)
  val LandOnlyApproved = (landed >= 0) implies (owned and landed == verified and landed == verdict and landed == tree)
}
