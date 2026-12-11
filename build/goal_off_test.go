package build

import "os"

// The tests written before the goal loop drive a fake builder that ends rounds on its own;
// they run with the rollback lever set. The goal tests turn the loop on with t.Setenv.
func init() { os.Setenv("KOGEN_GOAL_LOOP", "off") }
