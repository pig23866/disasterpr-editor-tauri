#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <stdint.h>

extern const uint8_t DISASTERPR_WEBVIEW2_LOADER_DLL[];
extern const uint64_t DISASTERPR_WEBVIEW2_LOADER_DLL_LEN;

static volatile LONG g_init_state = 0; /* 0 = uninit, 1 = loading, 2 = done */
static HMODULE g_webview2_mod = NULL;

typedef HRESULT (WINAPI *FnCompareBrowserVersions)(PCWSTR, PCWSTR, int *);
typedef HRESULT (WINAPI *FnCreateEnv)(void *);
typedef HRESULT (WINAPI *FnCreateEnvWithOptions)(PCWSTR, PCWSTR, void *, void *);
typedef HRESULT (WINAPI *FnGetAvailVersion)(PCWSTR, LPWSTR *);
typedef HRESULT (WINAPI *FnGetAvailVersionWithOptions)(PCWSTR, void *, LPWSTR *);

static FnCompareBrowserVersions p_CompareBrowserVersions = NULL;
static FnCreateEnv p_CreateCoreWebView2Environment = NULL;
static FnCreateEnvWithOptions p_CreateCoreWebView2EnvironmentWithOptions = NULL;
static FnGetAvailVersion p_GetAvailableCoreWebView2BrowserVersionString = NULL;
static FnGetAvailVersionWithOptions p_GetAvailableCoreWebView2BrowserVersionStringWithOptions = NULL;

static size_t wlen(const wchar_t *s) {
    size_t n = 0;
    while (s[n]) n++;
    return n;
}

static void wappend(wchar_t *dst, size_t cap, const wchar_t *src) {
    size_t d = wlen(dst);
    size_t i = 0;
    while (src[i] && d + i + 1 < cap) {
        dst[d + i] = src[i];
        i++;
    }
    dst[d + i] = L'\0';
}

static int write_dll_if_needed(const wchar_t *path) {
    HANDLE hr = CreateFileW(path, GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE, NULL, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, NULL);
    if (hr != INVALID_HANDLE_VALUE) {
        LARGE_INTEGER sz;
        int ok = GetFileSizeEx(hr, &sz) && ((uint64_t)sz.QuadPart == DISASTERPR_WEBVIEW2_LOADER_DLL_LEN);
        CloseHandle(hr);
        if (ok) return 1;
    }

    HANDLE hw = CreateFileW(path, GENERIC_WRITE, FILE_SHARE_READ, NULL, CREATE_ALWAYS, FILE_ATTRIBUTE_NORMAL, NULL);
    if (hw == INVALID_HANDLE_VALUE) {
        return 0;
    }

    DWORD written = 0;
    uint64_t total = 0;
    while (total < DISASTERPR_WEBVIEW2_LOADER_DLL_LEN) {
        uint64_t rem = DISASTERPR_WEBVIEW2_LOADER_DLL_LEN - total;
        DWORD chunk = (DWORD)(rem > 0x100000 ? 0x100000 : rem);
        if (!WriteFile(hw, DISASTERPR_WEBVIEW2_LOADER_DLL + total, chunk, &written, NULL) || written == 0) {
            CloseHandle(hw);
            DeleteFileW(path);
            return 0;
        }
        total += written;
    }
    CloseHandle(hw);
    return 1;
}

static void ensure_loaded(void) {
    if (InterlockedCompareExchange(&g_init_state, 0, 0) == 2) {
        return;
    }
    if (InterlockedCompareExchange(&g_init_state, 1, 0) == 0) {
        wchar_t dir[MAX_PATH * 2];
        wchar_t dll_path[MAX_PATH * 2];

        DWORD n = GetEnvironmentVariableW(L"LOCALAPPDATA", dir, MAX_PATH);
        if (n > 0 && n < MAX_PATH) {
            wappend(dir, MAX_PATH * 2, L"\\io.github.felix920506.disasterpr-editor");
            CreateDirectoryW(dir, NULL);
            dll_path[0] = L'\0';
            wappend(dll_path, MAX_PATH * 2, dir);
            wappend(dll_path, MAX_PATH * 2, L"\\WebView2Loader.dll");
            if (write_dll_if_needed(dll_path)) {
                g_webview2_mod = LoadLibraryW(dll_path);
            }
        }

        if (!g_webview2_mod) {
            DWORD t = GetTempPathW(MAX_PATH, dir);
            if (t > 0 && t < MAX_PATH) {
                dll_path[0] = L'\0';
                wappend(dll_path, MAX_PATH * 2, dir);
                wappend(dll_path, MAX_PATH * 2, L"disasterpr-editor-WebView2Loader.dll");
                if (write_dll_if_needed(dll_path)) {
                    g_webview2_mod = LoadLibraryW(dll_path);
                }
            }
        }

        if (g_webview2_mod) {
            p_CompareBrowserVersions = (FnCompareBrowserVersions)(void *)GetProcAddress(g_webview2_mod, "CompareBrowserVersions");
            p_CreateCoreWebView2Environment = (FnCreateEnv)(void *)GetProcAddress(g_webview2_mod, "CreateCoreWebView2Environment");
            p_CreateCoreWebView2EnvironmentWithOptions = (FnCreateEnvWithOptions)(void *)GetProcAddress(g_webview2_mod, "CreateCoreWebView2EnvironmentWithOptions");
            p_GetAvailableCoreWebView2BrowserVersionString = (FnGetAvailVersion)(void *)GetProcAddress(g_webview2_mod, "GetAvailableCoreWebView2BrowserVersionString");
            p_GetAvailableCoreWebView2BrowserVersionStringWithOptions = (FnGetAvailVersionWithOptions)(void *)GetProcAddress(g_webview2_mod, "GetAvailableCoreWebView2BrowserVersionStringWithOptions");
        }

        InterlockedExchange(&g_init_state, 2);
    } else {
        while (InterlockedCompareExchange(&g_init_state, 0, 0) != 2) {
            Sleep(1);
        }
    }
}

HRESULT WINAPI CompareBrowserVersions(PCWSTR v1, PCWSTR v2, int *result) {
    ensure_loaded();
    if (!p_CompareBrowserVersions) return E_FAIL;
    return p_CompareBrowserVersions(v1, v2, result);
}

HRESULT WINAPI CreateCoreWebView2Environment(void *handler) {
    ensure_loaded();
    if (!p_CreateCoreWebView2Environment) return E_FAIL;
    return p_CreateCoreWebView2Environment(handler);
}

HRESULT WINAPI CreateCoreWebView2EnvironmentWithOptions(PCWSTR browser_dir, PCWSTR user_data_dir, void *options, void *handler) {
    ensure_loaded();
    if (!p_CreateCoreWebView2EnvironmentWithOptions) return E_FAIL;
    return p_CreateCoreWebView2EnvironmentWithOptions(browser_dir, user_data_dir, options, handler);
}

HRESULT WINAPI GetAvailableCoreWebView2BrowserVersionString(PCWSTR browser_dir, LPWSTR *version_info) {
    ensure_loaded();
    if (!p_GetAvailableCoreWebView2BrowserVersionString) return E_FAIL;
    return p_GetAvailableCoreWebView2BrowserVersionString(browser_dir, version_info);
}

HRESULT WINAPI GetAvailableCoreWebView2BrowserVersionStringWithOptions(PCWSTR browser_dir, void *options, LPWSTR *version_info) {
    ensure_loaded();
    if (!p_GetAvailableCoreWebView2BrowserVersionStringWithOptions) return E_FAIL;
    return p_GetAvailableCoreWebView2BrowserVersionStringWithOptions(browser_dir, options, version_info);
}

void *__imp_CompareBrowserVersions = (void *)&CompareBrowserVersions;
void *__imp_CreateCoreWebView2Environment = (void *)&CreateCoreWebView2Environment;
void *__imp_CreateCoreWebView2EnvironmentWithOptions = (void *)&CreateCoreWebView2EnvironmentWithOptions;
void *__imp_GetAvailableCoreWebView2BrowserVersionString = (void *)&GetAvailableCoreWebView2BrowserVersionString;
void *__imp_GetAvailableCoreWebView2BrowserVersionStringWithOptions = (void *)&GetAvailableCoreWebView2BrowserVersionStringWithOptions;
