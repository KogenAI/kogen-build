package build

import (
	"os"
	"strings"
)

// expOn reports whether experiment row id is switched on in KOGEN_EXP, a comma- or space-separated list.
// With KOGEN_EXP unset every switch is off. This file exists only on the exp branch, which is never released.
func expOn(id string) bool {
	for _, s := range strings.FieldsFunc(os.Getenv("KOGEN_EXP"), func(r rune) bool { return r == ',' || r == ' ' }) {
		if s == id {
			return true
		}
	}
	return false
}
