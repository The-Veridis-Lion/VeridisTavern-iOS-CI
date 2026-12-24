// A separate macOS process reads only the app and simulator WebContent counters.
#include <libproc.h>
#include <pthread/qos.h>
#include <mach/mach_time.h>
#include <sys/resource.h>
#include <time.h>
#include <unistd.h>
#include <errno.h>
#include <stdlib.h>
#include <stdio.h>
int main(int argc,char **argv) {
    pthread_set_qos_class_self_np(QOS_CLASS_USER_INITIATED,0);
    mach_timebase_info_data_t tb;
    if (mach_timebase_info(&tb) != 0 || !tb.denom) return 2;
    const double ms=(double)tb.numer/tb.denom/1000000.0;
    // The standalone sleeper often woke 150 ms apart. Use the existing
    // external heartbeat and sample once on wake even after missed pulses.
    char pulses[512];
    for (;;) {
        ssize_t n=read(STDIN_FILENO,pulses,sizeof pulses);
        if (n<0 && errno==EINTR) continue;
        if (n<=0) return n<0 ? 3 : 0;
        struct timespec ts;
        clock_gettime(CLOCK_REALTIME,&ts);
        long long now=(long long)ts.tv_sec*1000+ts.tv_nsec/1000000;
        for(int i=1;i<argc;i++) {
            struct rusage_info_v2 info={0};
            int pid=atoi(argv[i]);
            if(pid<1 || proc_pid_rusage(pid,RUSAGE_INFO_V2,(rusage_info_t *)&info)!=0) continue;
            printf("[%lld,%d,%.3f,%llu,%llu,%llu,%.3f,%zd]\n",now,i-1,
                (info.ri_user_time+info.ri_system_time)*ms,
                (unsigned long long)(info.ri_resident_size/1024),
                (unsigned long long)(info.ri_phys_footprint/1024),
                (unsigned long long)info.ri_pageins, mach_absolute_time()*ms,n);
        }
        fflush(stdout);
    }
    return 0;
}
