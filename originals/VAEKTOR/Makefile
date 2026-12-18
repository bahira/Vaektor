CC ?= cc
CFLAGS ?= -O3 -std=c99 -Wall -Wextra -Werror
.PHONY: test clean
test: native_runner_clang native_runner_gcc
	node test_transactional_v06.js
	node test_wasm_se3.js
	node test_differential.js ./native_runner_clang
	node test_differential.js ./native_runner_gcc
native_runner_clang: vaektor_wasm.c native_runner.c
	clang $(CFLAGS) $^ -o $@
native_runner_gcc: vaektor_wasm.c native_runner.c
	gcc $(CFLAGS) $^ -o $@
clean:
	rm -f native_runner_clang native_runner_gcc
