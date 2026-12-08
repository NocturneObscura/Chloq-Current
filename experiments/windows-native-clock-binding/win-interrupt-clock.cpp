// Diagnostic-only synchronous clocks. No file system, network, timers,
// subprocess or power control. Only the fixed current process/Kernel32 exports.
#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>
#include <cstdint>
#include <cstring>
#include <limits>
#include <node_api.h>

namespace {
template<class T> T symbol(HMODULE h, const char* name) {
  const FARPROC raw = h ? GetProcAddress(h,name) : nullptr;
  T result{};
  static_assert(sizeof(raw)==sizeof(result));
  std::memcpy(&result,&raw,sizeof(result));
  return result;
}
using PreciseClock=void (WINAPI *)(PULONGLONG);
using UptimeClock=ULONGLONG (WINAPI *)();
const HMODULE host=GetModuleHandleW(nullptr);
const HMODULE kernel=GetModuleHandleW(L"kernel32.dll");
const auto create_bigint=symbol<decltype(&napi_create_bigint_uint64)>(host,"napi_create_bigint_uint64");
const auto create_function=symbol<decltype(&napi_create_function)>(host,"napi_create_function");
const auto set_property=symbol<decltype(&napi_set_named_property)>(host,"napi_set_named_property");
const auto throw_error=symbol<decltype(&napi_throw_error)>(host,"napi_throw_error");
const auto uptime=symbol<UptimeClock>(kernel,"GetTickCount64");
const auto biased_precise=symbol<PreciseClock>(kernel,"QueryInterruptTimePrecise");
const auto unbiased_precise=symbol<PreciseClock>(kernel,"QueryUnbiasedInterruptTimePrecise");

napi_value unavailable(napi_env env) {
  if(throw_error)static_cast<void>(throw_error(env,"WINDOWS_INTERRUPT_CLOCK_UNAVAILABLE",
                                              "Required Windows interrupt clock unavailable"));
  return nullptr;
}
napi_value ticks(napi_env env,std::uint64_t value) {
  napi_value result{};
  if(!create_bigint||create_bigint(env,value,&result)!=napi_ok)return unavailable(env);
  return result;
}
// Windows explicitly documents GetTickCount64 as including suspend. Its
// real resolution is ~10-16 ms; scaling does not create artificial precision.
napi_value read_suspend(napi_env env,napi_callback_info) {
  if(!uptime)return unavailable(env);
  const auto ms=uptime();
  if(ms>std::numeric_limits<std::uint64_t>::max()/10000U)return unavailable(env);
  return ticks(env,ms*10000U);
}
napi_value read_biased(napi_env env,napi_callback_info) {
  if(!biased_precise)return unavailable(env);
  ULONGLONG raw{};
  biased_precise(&raw);
  return ticks(env,raw);
}
napi_value read_awake(napi_env env,napi_callback_info) {
  if(!unbiased_precise)return unavailable(env);
  ULONGLONG raw{};
  unbiased_precise(&raw);
  return ticks(env,raw);
}
bool define(napi_env env,napi_value exports,const char* name,napi_callback call) {
  napi_value function{};
  return create_function(env,name,NAPI_AUTO_LENGTH,call,nullptr,&function)==napi_ok&&
         set_property(env,exports,name,function)==napi_ok;
}
}
NAPI_MODULE_INIT() {
  if(!create_bigint||!create_function||!set_property||!throw_error)return unavailable(env);
  if(!define(env,exports,"readSuspendTicks",read_suspend)||
     !define(env,exports,"readBiasedPreciseTicks",read_biased)||
     !define(env,exports,"readAwakeTicks",read_awake))return unavailable(env);
  return exports;
}
