.PHONY: check

check:
	@sh scripts/check.sh 'test -z "$$(gofmt -l .)"' 'go build ./...' 'go vet ./...' 'GOFLAGS=-trimpath go test ./...'
