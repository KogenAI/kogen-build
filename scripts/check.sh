#!/bin/sh

work=$(mktemp -d) || exit 1
trap 'rm -rf "$work"' 0
trap 'exit 1' HUP INT TERM

failed=0
: > "$work/summary"
for command do
	if sh -c "$command" > "$work/output" 2>&1; then
		printf 'PASS %s\n' "$command" >> "$work/summary"
	else
		failed=1
		printf '== FAIL %s\n' "$command"
		cat "$work/output"
		printf '\n'
		printf 'FAIL %s\n' "$command" >> "$work/summary"
	fi
done

printf 'check summary:\n'
cat "$work/summary"
exit "$failed"
