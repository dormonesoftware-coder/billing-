package shop.billing.printer;

import java.io.*;
import java.util.Arrays;

/** A pretend printer on the other end. Run by printer-app/build.sh. */
public class JobTest {
  static byte[] got;
  static Job.Result talk(int[] status, boolean answers, byte[] bill, boolean... must) throws Exception {
    PipedOutputStream out = new PipedOutputStream(); PipedInputStream printer = new PipedInputStream(out, 200_000);
    PipedOutputStream back = new PipedOutputStream(); PipedInputStream in = new PipedInputStream(back);
    ByteArrayOutputStream all = new ByteArrayOutputStream();
    Thread t = new Thread(() -> { try {
      printer.readNBytes(6);
      if (status != null) { back.write(status[0]); back.write(status[1]); back.flush(); }
      byte[] b = printer.readNBytes(bill.length + 11); all.write(b);
      if (answers) { back.write(new byte[] {0x37, 0x22}); back.write(b, b.length - 4, 4); back.write(0); back.flush(); }
      Thread.sleep(700);
    } catch (Exception e) { /* closed */ } });
    t.setDaemon(true); t.start();
    Job.Result r = Job.send(in, out, bill, must.length > 0, 200, 400, 200);
    got = all.toByteArray();
    return r;
  }
  static void is(Object a, Object b) { if (!a.equals(b)) throw new AssertionError("wanted " + b + ", got " + a); }
  public static void main(String[] x) throws Exception {
    byte[] bill = new byte[45_123]; new java.util.Random(1).nextBytes(bill);
    is(talk(new int[] {0x12, 0x12}, true, bill), Job.Result.OK);
    is(Arrays.equals(Arrays.copyOf(got, bill.length), bill), true); // every byte, in order
    is(talk(new int[] {0x12, 0x72}, true, bill), Job.Result.PAPER); is(got.length, 0);
    is(talk(new int[] {0x16, 0x12}, true, bill), Job.Result.COVER); is(got.length, 0);
    is(talk(new int[] {0x12, 0x12}, false, bill), Job.Result.UNSURE);
    is(talk(null, false, bill), Job.Result.SENT); // a printer that never talks back
    is(Arrays.equals(Arrays.copyOf(got, bill.length), bill), true);
    is(talk(null, false, bill, true), Job.Result.OFF); is(got.length, 0); // a line that went dead: nothing sent
    is(talk(new int[] {0x12, 0x12}, true, bill, true), Job.Result.OK);
    System.out.println("printer app test ok");
  }
}
