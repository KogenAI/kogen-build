package main

import (
	"flag"
	"fmt"
	"os"

	"github.com/KogenAI/kogen-build/replay"
)

func main() {
	var o replay.Options
	flag.StringVar(&o.Studio, "studio", "", "")
	flag.StringVar(&o.Build, "build", "", "")
	flag.StringVar(&o.EUBuild, "eu-build", "", "")
	flag.StringVar(&o.Lab, "lab", "", "")
	flag.StringVar(&o.Workspace, "workspace", "", "")
	flag.StringVar(&o.Product, "product", "", "")
	flag.Parse()
	if o.Studio == "" || o.Build == "" || o.EUBuild == "" || o.Lab == "" || o.Workspace == "" || o.Product == "" || flag.NArg() != 0 {
		fmt.Fprintln(os.Stderr, "all replay flags are required")
		os.Exit(2)
	}
	b, err := replay.Execute(o)
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	fmt.Println(string(b))
}
