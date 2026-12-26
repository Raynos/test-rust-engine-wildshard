// The clock of an Apple graphics card, as macOS counts it: how long the card was at each step. It only reads, and
// needs no rights. Each line it gets on stdin ends a stretch, and it answers with that stretch in one line:
//   <share of the time the card was awake, 0 to 1> <its mean clock while awake, MHz>
// The first stretch begins with the program. If something can't be read, it says so on stderr and ends with 1.
#include <CoreFoundation/CoreFoundation.h>
#include <IOKit/IOKitLib.h>
#include <stdio.h>
#include <string.h>

// From libIOReport, which has no header. Apple may change it without a word.
typedef struct IOReportSubscription *Subscription;
extern CFMutableDictionaryRef IOReportCopyChannelsInGroup(CFStringRef, CFStringRef, uint64_t, uint64_t, uint64_t);
extern Subscription IOReportCreateSubscription(void *, CFMutableDictionaryRef, CFMutableDictionaryRef *, uint64_t, CFTypeRef);
extern CFDictionaryRef IOReportCreateSamples(Subscription, CFMutableDictionaryRef, CFTypeRef);
extern CFDictionaryRef IOReportCreateSamplesDelta(CFDictionaryRef, CFDictionaryRef, CFTypeRef);
extern CFStringRef IOReportChannelGetChannelName(CFDictionaryRef);
extern int IOReportStateGetCount(CFDictionaryRef);
extern int64_t IOReportStateGetResidency(CFDictionaryRef, int);

enum { MOST = 64 };
static double mhz[MOST]; // The first step is "off", with 0 MHz, in the list as in the counter.
static int steps;

static int fail(const char *why) { fprintf(stderr, "the card's clock can't be read: %s\n", why); return 1; }

static void read_steps(void) {
  io_iterator_t all;
  if (IOServiceGetMatchingServices(kIOMainPortDefault, IOServiceMatching("AppleARMIODevice"), &all)) return;
  for (io_object_t one; (one = IOIteratorNext(all)); IOObjectRelease(one)) {
    io_name_t name;
    if (IORegistryEntryGetName(one, name) || strcmp(name, "pmgr")) continue;
    CFDataRef data = IORegistryEntryCreateCFProperty(one, CFSTR("voltage-states9"), NULL, 0);
    if (!data) continue;
    // Pairs of clock and voltage. Older chips count in Hz, newer ones in kHz.
    const uint32_t *words = (const uint32_t *)CFDataGetBytePtr(data);
    int many = (int)(CFDataGetLength(data) / 8);
    for (steps = 0; steps < many && steps < MOST; steps++) mhz[steps] = words[2 * steps] / (words[2 * steps] > 1e7 ? 1e6 : 1e3);
    CFRelease(data);
  }
  IOObjectRelease(all);
}

int main(void) {
  read_steps();
  if (steps < 2 || mhz[0] != 0) return fail("no list of its steps");
  CFMutableDictionaryRef channels = IOReportCopyChannelsInGroup(CFSTR("GPU Stats"), CFSTR("GPU Performance States"), 0, 0, 0), ours = NULL;
  Subscription counter = channels ? IOReportCreateSubscription(NULL, channels, &ours, 0, NULL) : NULL;
  CFDictionaryRef before = counter ? IOReportCreateSamples(counter, ours, NULL) : NULL;
  if (!before) return fail("no counter");
  for (char line[64]; fgets(line, sizeof line, stdin);) {
    CFDictionaryRef now = IOReportCreateSamples(counter, ours, NULL), change = now ? IOReportCreateSamplesDelta(before, now, NULL) : NULL;
    CFArrayRef list = change ? CFDictionaryGetValue(change, CFSTR("IOReportChannels")) : NULL;
    int told = 0;
    for (CFIndex i = 0; list && i < CFArrayGetCount(list); i++) {
      CFDictionaryRef one = CFArrayGetValueAtIndex(list, i);
      if (CFStringCompare(IOReportChannelGetChannelName(one), CFSTR("GPUPH"), 0) != kCFCompareEqualTo) continue;
      // The counter has room for more steps than the card has: 16 for the 14 of an M5 Max. Nothing may be in the rest.
      int many = IOReportStateGetCount(one);
      if (many < steps) return fail("the counter has too few steps");
      double all = 0, awake = 0, sum = 0;
      for (int s = 0; s < many; s++) {
        double time = (double)IOReportStateGetResidency(one, s);
        if (s >= steps && time > 0) return fail("a step that isn't in the list");
        if (s >= steps) continue;
        all += time;
        if (s) { awake += time; sum += time * mhz[s]; }
      }
      if (all <= 0) return fail("the counter stands still");
      printf("%.4f %.0f\n", awake / all, awake > 0 ? sum / awake : 0);
      told = 1;
    }
    if (!told) return fail("the counter says nothing");
    fflush(stdout);
    CFRelease(before); CFRelease(change);
    before = now;
  }
  return 0;
}
