module preservedArchiveResume {
  var recorded: str
  var phase: str
  var intact: bool
  var verified: bool
  var held: bool
  var generation: int
  var attempts: int
  var wakes: int

  action init = {
    nondet p = oneOf(Set("preserved", "fenced"))
    nondet bytesOK = oneOf(Set(true, false))
    all {
      recorded' = p,
      phase' = p,
      intact' = bytesOK,
      verified' = false,
      held' = false,
      generation' = if (p == "fenced") 1 else 0,
      attempts' = 0,
      wakes' = 0,
    }
  }
  action verify = all {
    not(verified), not(held),
    verified' = intact,
    held' = not(intact),
    recorded' = recorded, phase' = phase, intact' = intact,
    generation' = generation, attempts' = attempts, wakes' = wakes,
  }
  action fence = all {
    verified, phase == "preserved",
    phase' = "fenced", generation' = 1,
    recorded' = recorded, intact' = intact, verified' = verified, held' = held,
    attempts' = attempts, wakes' = wakes,
  }
  action create = all {
    verified, phase == "fenced",
    phase' = "created", attempts' = 1, wakes' = 1,
    recorded' = recorded, intact' = intact, verified' = verified, held' = held,
    generation' = generation,
  }
  action stay = all {
    any { held, phase == "created" },
    recorded' = recorded, phase' = phase, intact' = intact, verified' = verified,
    held' = held, generation' = generation, attempts' = attempts, wakes' = wakes,
  }
  action step = any { verify, fence, create, stay }
  val HoldBeforeEffects = not(intact) implies (attempts == 0 and wakes == 0 and phase == recorded)
  val VerifyBeforeAdvance = (phase != recorded) implies verified
  val ResumeRecordedPhase = (recorded == "fenced") implies (generation == 1 and phase != "preserved")
  val CreateOnce = (attempts == wakes and attempts <= 1)
}
