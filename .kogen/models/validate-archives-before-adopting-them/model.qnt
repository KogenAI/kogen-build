module archiveAdoption {
  var evidenceEqual: bool
  var receiptsEqual: bool
  var phase: str
  var attempts: int
  var wakes: int

  action init = {
    nondet e = oneOf(Set(true, false))
    nondet r = oneOf(Set(true, false))
    all {
      evidenceEqual' = e,
      receiptsEqual' = r,
      phase' = "candidate",
      attempts' = 0,
      wakes' = 0,
    }
  }
  action validate = all {
    phase == "candidate",
    phase' = if (evidenceEqual and receiptsEqual) "preserved" else "held",
    evidenceEqual' = evidenceEqual,
    receiptsEqual' = receiptsEqual,
    attempts' = attempts,
    wakes' = wakes,
  }
  action advance = all {
    phase == "preserved",
    phase' = "created",
    evidenceEqual' = evidenceEqual,
    receiptsEqual' = receiptsEqual,
    attempts' = 1,
    wakes' = 1,
  }
  action stay = all {
    any { phase == "held", phase == "created" },
    phase' = phase,
    evidenceEqual' = evidenceEqual,
    receiptsEqual' = receiptsEqual,
    attempts' = attempts,
    wakes' = wakes,
  }
  action step = any { validate, advance, stay }
  val ValidBeforeAdvance = (phase == "preserved" or phase == "created") implies (evidenceEqual and receiptsEqual)
  val HeldWithoutEffects = phase == "held" implies (attempts == 0 and wakes == 0)
  val CreatedOnce = phase == "created" implies (attempts == 1 and wakes == 1)
}
