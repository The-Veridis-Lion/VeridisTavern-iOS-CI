// A separate macOS process reads only the app and simulator WebContent counters.
#include <libproc.h>
#include <pthread/qos.h>
#include <mach/mach_time.h>
#include <sys/resource.h>
#include <time.h>
#include <unistd.h>
#include <stdlib.h>
#include <stdio.h>
int main(int argc,char **argv) {
    pthread_set_qos_class_self_np(QOS_CLASS_USER_INITIATED,0);
    mach_timebase_info_data_t tb;
    if (mach_timebase_info(&tb) != 0 || !tb.denom) return 2;
    const double ms=(double)tb.numer/tb.denom/1000000.0;
    const pid_t parent=getppid();
    for(int round=0;round<36000 && parent==getppid();round++) {
        struct timespec ts;
        clock_gettime(CLOCK_REALTIME,&ts);
        long long now=(long long)ts.tv_sec*1000+ts.tv_nsec/1000000;
        for(int i=1;i<argc;i++) {
            struct rusage_info_v2 info={0};
            int pid=atoi(argv[i]);
            if(pid<1 || proc_pid_rusage(pid,RUSAGE_INFO_V2,(rusage_info_t *)&info)!=0) continue;
            printf("[%lld,%d,%.3f,%llu,%llu,%llu,%.3f]\n",now,i-1,
                (info.ri_user_time+info.ri_system_time)*ms,
                (unsigned long long)(info.ri_resident_size/1024),
                (unsigned long long)(info.ri_phys_footprint/1024),
                (unsigned long long)info.ri_pageins, mach_absolute_time()*ms);
        }
        fflush(stdout);
        // Relative sleeps on the hosted Mac bunched up at ~140 ms. Request
        // a monotonic deadline and record actual gaps, including missed ones.
        mach_wait_until(mach_absolute_time() + (uint64_t)(20.0/ms));
    }
    return 0;
}
