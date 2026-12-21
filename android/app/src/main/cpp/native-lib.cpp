// Inicia o Node.js (nodejs-mobile) dentro do app e manda o console para o logcat
#include <jni.h>
#include <string>
#include <cstdlib>
#include <cstring>
#include <pthread.h>
#include <unistd.h>
#include <android/log.h>
#include "node.h"

static int pipe_stdout[2];
static int pipe_stderr[2];
static pthread_t thread_stdout;
static pthread_t thread_stderr;
static const char *TAG = "PERFIL-NODE";
static FILE *log_file = nullptr;
static pthread_mutex_t log_lock = PTHREAD_MUTEX_INITIALIZER;

static void *log_thread(void *arg) {
    int fd = *(int *) arg;
    int prio = fd == pipe_stderr[0] ? ANDROID_LOG_ERROR : ANDROID_LOG_INFO;
    char buf[2048];
    ssize_t n;
    while ((n = read(fd, buf, sizeof buf - 1)) > 0) {
        if (buf[n - 1] == '\n') --n;
        buf[n] = 0;
        __android_log_write(prio, TAG, buf);
        if (log_file) {
            pthread_mutex_lock(&log_lock);
            fprintf(log_file, "%s%s\n", prio == ANDROID_LOG_ERROR ? "[erro] " : "", buf);
            fflush(log_file);
            pthread_mutex_unlock(&log_lock);
        }
    }
    return nullptr;
}

static int redirect_output() {
    setvbuf(stdout, nullptr, _IONBF, 0);
    setvbuf(stderr, nullptr, _IONBF, 0);
    if (pipe(pipe_stdout) == -1 || pipe(pipe_stderr) == -1) return -1;
    dup2(pipe_stdout[1], STDOUT_FILENO);
    dup2(pipe_stderr[1], STDERR_FILENO);
    if (pthread_create(&thread_stdout, nullptr, log_thread, &pipe_stdout[0]) == -1) return -1;
    if (pthread_create(&thread_stderr, nullptr, log_thread, &pipe_stderr[0]) == -1) return -1;
    pthread_detach(thread_stdout);
    pthread_detach(thread_stderr);
    return 0;
}

extern "C" JNIEXPORT jint JNICALL
Java_br_bruno_perfil_tv_NodeService_startNodeWithArguments(JNIEnv *env, jobject, jobjectArray arguments, jstring logPath) {
    const char *lp = env->GetStringUTFChars(logPath, nullptr);
    log_file = fopen(lp, "a");
    env->ReleaseStringUTFChars(logPath, lp);
    jsize argc = env->GetArrayLength(arguments);
    size_t total = 0;
    for (int i = 0; i < argc; i++) {
        auto s = (jstring) env->GetObjectArrayElement(arguments, i);
        const char *c = env->GetStringUTFChars(s, nullptr);
        total += strlen(c) + 1;
        env->ReleaseStringUTFChars(s, c);
    }
    // o Node exige que os argumentos fiquem num bloco contínuo de memória
    char *buffer = (char *) calloc(total, sizeof(char));
    char **argv = (char **) calloc(argc, sizeof(char *));
    char *pos = buffer;
    for (int i = 0; i < argc; i++) {
        auto s = (jstring) env->GetObjectArrayElement(arguments, i);
        const char *c = env->GetStringUTFChars(s, nullptr);
        size_t len = strlen(c);
        memcpy(pos, c, len);
        argv[i] = pos;
        pos += len + 1;
        env->ReleaseStringUTFChars(s, c);
    }
    redirect_output();
    return jint(node::Start(argc, argv));
}
