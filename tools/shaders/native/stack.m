// How many bytes does each shader keep for itself outside the registers? Compiles Metal texts to a binary archive and reads that
// number from the compiler's own notes in it. Draws nothing. One line in: "<vertex or -> <fragment, kernel or -> <samples> <depth format or 0>
// <colour formats, a,b or ->", the first two being files. One line out: "<stack of the first> <of the second> <registers, two numbers> <bytes of code, two numbers>",
// or "FAILED ...". The format of the notes isn't documented: whoever uses this has to try a shader first whose bytes are known.
#import <Metal/Metal.h>
#include <mach-o/loader.h>

/// The field of the notes' main table with one thread's registers, of 32 bits each, and with the bytes of its stack. A table begins with the way back to its list of
/// fields, and that list with its own size, two bytes each.
enum { ROOT_TO_MAIN = 0, REGISTERS = 0, STACK = 14 };
static uint32_t u32(const uint8_t *b, size_t at) { uint32_t v; memcpy(&v, b + at, 4); return v; }
static uint16_t u16(const uint8_t *b, size_t at) { uint16_t v; memcpy(&v, b + at, 2); return v; }
/// Where field `n` of the table at `t` lies, or 0 if it has none (then its value is 0 too).
static size_t field(const uint8_t *b, size_t size, size_t t, unsigned n) {
  if (t + 4 > size) return 0;
  int64_t list = (int64_t)t - (int32_t)u32(b, t);
  if (list < 0 || (size_t)list + 4 > size || 4 + 2 * n + 2 > u16(b, list) || (size_t)list + 4 + 2 * n + 2 > size) return 0;
  uint16_t off = u16(b, list + 4 + 2 * n);
  return off && t + off + 4 <= size ? t + off : 0;
}
static long notes(const uint8_t *b, size_t size, long *registers) {
  if (size < 8) return -1;
  size_t to = field(b, size, u32(b, 0), ROOT_TO_MAIN);
  if (!to) return -1;
  size_t main = to + u32(b, to), used = field(b, size, main, REGISTERS), at = field(b, size, main, STACK);
  *registers = used ? (long)u32(b, used) : 0;
  return at ? (long)u32(b, at) : 0;
}
/// Looks for the stage's own program in a program: its notes, and how long its code is.
static void look(const uint8_t *b, size_t size, const char *stage, BOOL inside, long *bytes, long *registers, long *code) {
  const struct mach_header_64 *h = (const void *)b;
  if (size < sizeof *h || h->magic != MH_MAGIC_64) return;
  size_t at = sizeof *h;
  for (uint32_t c = 0; c < h->ncmds && at + 8 <= size; c++) {
    const struct load_command *l = (const void *)(b + at);
    if (l->cmd == LC_SEGMENT_64) {
      const struct segment_command_64 *g = (const void *)l;
      const struct section_64 *s = (const void *)(g + 1);
      for (uint32_t i = 0; i < g->nsects; i++) {
        if ((size_t)s[i].offset + s[i].size > size) continue;
        const uint8_t *in = b + s[i].offset;
        BOOL own = !strncmp(s[i].sectname, stage, 16);
        if (inside && own && !strncmp(s[i].segname, "__GPU_METADATA", 16)) *bytes = notes(in, s[i].size, registers);
        else if (inside && !strncmp(s[i].sectname, "__text", 16)) *code = (long)s[i].size;
        else if (!inside && own) look(in, s[i].size, stage, YES, bytes, registers, code);
      }
    }
    at += l->cmdsize;
  }
}
static uint32_t big(const uint8_t *b, size_t at) { return CFSwapInt32BigToHost(u32(b, at)); }

int main(void) {
  id<MTLDevice> device = MTLCreateSystemDefaultDevice();
  NSURL *file = [NSURL fileURLWithPath:[NSTemporaryDirectory() stringByAppendingPathComponent:[NSString stringWithFormat:@"stack-%d.bin", getpid()]]];
  char line[8192], first[2048], second[2048], colours[512]; unsigned samples, depth;
  while (fgets(line, sizeof line, stdin)) @autoreleasepool {
    if (sscanf(line, "%2047s %2047s %u %u %511s", first, second, &samples, &depth, colours) != 5) { printf("FAILED: not understood\n"); fflush(stdout); continue; }
    NSError *e = nil; id<MTLFunction> f[2] = {nil, nil};
    for (int i = 0; i < 2 && !e; i++) {
      const char *path = i ? second : first;
      if (!strcmp(path, "-")) continue;
      NSString *text = [NSString stringWithContentsOfFile:@(path) encoding:NSUTF8StringEncoding error:&e];
      id<MTLLibrary> l = text ? [device newLibraryWithSource:text options:[MTLCompileOptions new] error:&e] : nil;
      if (l) { e = nil; f[i] = [l newFunctionWithName:l.functionNames.firstObject]; } // only warnings
    }
    id<MTLBinaryArchive> a = e ? nil : [device newBinaryArchiveWithDescriptor:[MTLBinaryArchiveDescriptor new] error:&e];
    BOOL kernel = f[1].functionType == MTLFunctionTypeKernel, ok = NO;
    if (a && kernel) {
      MTLComputePipelineDescriptor *d = [MTLComputePipelineDescriptor new];
      d.computeFunction = f[1];
      ok = [a addComputePipelineFunctionsWithDescriptor:d error:&e];
    } else if (a) {
      MTLRenderPipelineDescriptor *d = [MTLRenderPipelineDescriptor new];
      d.vertexFunction = f[0]; d.fragmentFunction = f[1]; d.rasterSampleCount = samples; d.depthAttachmentPixelFormat = depth;
      d.inputPrimitiveTopology = MTLPrimitiveTopologyClassTriangle;
      int n = 0;
      if (strcmp(colours, "-")) for (char *w = strtok(colours, ","); w; w = strtok(NULL, ",")) d.colorAttachments[n++].pixelFormat = atoi(w);
      ok = [a addRenderPipelineFunctionsWithDescriptor:d error:&e];
    }
    NSData *data = ok && [a serializeToURL:file error:&e] ? [NSData dataWithContentsOfURL:file] : nil;
    if (!data) {
      printf("FAILED: %s\n", [e.localizedDescription stringByReplacingOccurrencesOfString:@"\n" withString:@" "].UTF8String ?: "no reason given");
      fflush(stdout); continue;
    }
    // A list of programs, one for each kind of machine; numbers have their large end first.
    const uint8_t *b = data.bytes; long bytes[2] = {-1, -1}, registers[2] = {0, 0}, code[2] = {0, 0};
    for (uint32_t i = 0; data.length > 8 && i < big(b, 4) && 8 + 20 * (i + 1) <= data.length; i++) {
      size_t at = big(b, 8 + 20 * i + 8), size = big(b, 8 + 20 * i + 12);
      if (at + size > data.length) continue;
      look(b + at, size, "__vertex", NO, &bytes[0], &registers[0], &code[0]);
      look(b + at, size, kernel ? "__compute" : "__fragment", NO, &bytes[1], &registers[1], &code[1]);
    }
    printf("%ld %ld %ld %ld %ld %ld\n", bytes[0], bytes[1], registers[0], registers[1], code[0], code[1]); fflush(stdout);
  }
  [NSFileManager.defaultManager removeItemAtURL:file error:nil];
  return 0;
}
