#ifndef SHELLED_H
#define SHELLED_H

#include <stdint.h>
#include <stddef.h>

#ifdef __cplusplus
extern "C" {
#endif

typedef struct ShelledGuestRegs {
    uint64_t *x;
    uint64_t *v;
    uint64_t *sp;
    uint64_t *pc;
    uint32_t *nzcv;
    uint32_t _pad;
} ShelledGuestRegs;

typedef uint64_t (*ShelledBridgeFn)(void *ctx, void *interp, const char *name, ShelledGuestRegs *regs);
typedef void (*ShelledLogFn)(void *ctx, const uint8_t *ptr, size_t len);
typedef uint64_t (*ShelledClassResolverFn)(void *ctx, const char *name);

void *shelled_init(void);
void shelled_destroy(void *handle);
void *shelled_default_interpreter(void);
void shelled_set_log_fn(void *handle, ShelledLogFn cb, void *ctx);
void shelled_set_class_resolver(void *handle, ShelledClassResolverFn cb, void *ctx);

uint64_t shelled_register_callback(void *handle, const char *name, void *ctx, ShelledBridgeFn cb);
uint64_t shelled_register_native_symbol(void *handle, const char *name, uint64_t addr);
uint64_t shelled_register_native_symbol_gp(void *handle, const char *name, uint64_t addr);
uint64_t shelled_register_rust_libc(void *handle, const char *name);
uint64_t shelled_register_orig(void *handle, uint64_t native_imp);

uint64_t shelled_dlopen(void *handle, const char *path, uint64_t flags);
uint64_t shelled_dlopen_default(const char *path, uint64_t flags);
uint64_t shelled_dlsym_export(void *handle, int image, const char *symbol);
int shelled_dlclose(void *handle, uint64_t image_handle);
int shelled_load_dylib(void *handle, const char *path);
int shelled_load_dylib_bytes(void *handle, const char *name, const uint8_t *data, size_t len);
int shelled_run_constructors(void *handle, int image);
int shelled_call_export(void *handle, int image, const char *symbol, const uint64_t *args, size_t argc, uint64_t *out);
uint64_t shelled_invoke_guest_args(void *handle, uint64_t guest_addr, const uint64_t *args, size_t argc);
uint64_t shelled_invoke_guest_args_fp(void *handle, uint64_t guest_addr,
                                      const uint64_t *xargs, size_t xargc,
                                      const uint64_t *qargs, size_t qargc,
                                      uint64_t *out_regs);

void shelled_set_max_steps(void *handle, uint64_t steps);
const char *shelled_last_error(void *handle);

const char *shelled_guest_read_cstr(void *handle, uint64_t addr);
uint64_t shelled_guest_write_cstr(void *handle, const char *s);
int shelled_guest_read_bytes(void *handle, uint64_t addr, uint8_t *buf, size_t len);
int shelled_guest_write_bytes(void *handle, uint64_t addr, const uint8_t *buf, size_t len);
int shelled_guest_read_u64(void *handle, uint64_t addr, uint64_t *out);
int shelled_guest_write_u64(void *handle, uint64_t addr, uint64_t v);
uint64_t shelled_guest_alloc(void *handle, size_t size, size_t align);

int shelled_image_export_count(void *handle, int image);
const char *shelled_image_export_name(void *handle, int image, int index);

uint64_t shelled_objc_resolve_class(void *handle, uint64_t ptr);
uint64_t shelled_objc_host_class_named(void *handle, const char *name);
uint64_t shelled_objc_translate_addr(void *handle, uint64_t addr);
int shelled_dispatch_once_begin(void *handle, uint64_t predicate);

void shelled_free_string(char *ptr);
int shelled_is_guest_addr(uint64_t addr);
uint64_t shelled_guest_base(void);

#ifdef __cplusplus
}
#endif

#endif
