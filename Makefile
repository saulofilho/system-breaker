# SYSTEM BREAKER: `make` = parameters, WASM core, every test.
CXX ?= clang++
EMCC ?= emcc
# contract=off: no fused multiply-add, so native and WASM give the same bits.
CXXFLAGS := -std=c++17 -O2 -ffp-contract=off -Wall -Wextra -Wpedantic -Icore
ifeq ($(shell uname),Darwin)
  SDK := $(shell xcrun --show-sdk-path 2>/dev/null)
  CXXFLAGS += -stdlib++-isystem $(SDK)/usr/include/c++/v1
endif
HDRS := core/filters.h core/effects.h core/osc.h core/studio.h core/maths.h core/params.gen.h
WASM := docs/wasm/breaker.wasm

.PHONY: all test wasm sw clean
all: wasm sw test
core/params.gen.h: docs/js/params.json tools/gen_params.py
	python3 tools/gen_params.py
build/render: tests/render.cpp core/studio.cpp core/synths.cpp core/effects.cpp $(HDRS)
	@mkdir -p build
	$(CXX) $(CXXFLAGS) -o $@ tests/render.cpp core/studio.cpp core/synths.cpp core/effects.cpp
wasm: $(WASM)
$(WASM): core/studio.cpp core/synths.cpp core/effects.cpp core/wasm_api.cpp $(HDRS)
	@mkdir -p docs/wasm
	$(EMCC) -std=c++17 -O3 -ffp-contract=off -Icore -fno-exceptions -fno-rtti -sSTANDALONE_WASM --no-entry \
	  -sINITIAL_MEMORY=150994944 -sSTACK_SIZE=131072 -o $@ core/studio.cpp core/synths.cpp core/effects.cpp core/wasm_api.cpp
sw: $(WASM)
	node tools/build-sw.mjs
test: build/render $(WASM)
	node tests/script.mjs build/script.txt
	./build/render build/script.txt build/native.f32
	node --test tests/*.test.mjs
clean:
	rm -rf build
