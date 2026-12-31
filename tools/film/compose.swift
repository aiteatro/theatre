// AITeatro · compose.swift · Puts the frames and the sound of the teaser together (macOS).
//   compose <folder with frames> <sound.wav> <out.mp4> <fps> <Mbit/s>
import AVFoundation
import CoreImage
import ImageIO

let a = CommandLine.arguments
let dir = a[1]
let wav = URL(fileURLWithPath: a[2])
let out = URL(fileURLWithPath: a[3])
let fps = Int32(a[4])!
let mb = Double(a[5])!
let fs = try! FileManager.default.contentsOfDirectory(atPath: dir).filter { $0.hasSuffix(".jpg") }.sorted()
func frame(_ f: String) -> CGImage {
  let s = CGImageSourceCreateWithURL(URL(fileURLWithPath: dir + "/" + f) as CFURL, nil)!
  return CGImageSourceCreateImageAtIndex(s, 0, nil)!
}
let p = frame(fs[0])
let W = p.width
let H = p.height
try? FileManager.default.removeItem(at: out)
let w = try! AVAssetWriter(outputURL: out, fileType: .mp4)
w.shouldOptimizeForNetworkUse = true
let colours: [String: Any] = [
  AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_709_2,
  AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_709_2,
  AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_709_2,
]
let v = AVAssetWriterInput(
  mediaType: .video,
  outputSettings: [
    AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: W, AVVideoHeightKey: H,
    AVVideoColorPropertiesKey: colours,
    AVVideoCompressionPropertiesKey: [
      AVVideoAverageBitRateKey: Int(mb * 1e6), AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel,
      AVVideoMaxKeyFrameIntervalKey: Int(fps) * 2, AVVideoExpectedSourceFrameRateKey: fps,
    ],
  ])
v.expectsMediaDataInRealTime = false
let ad = AVAssetWriterInputPixelBufferAdaptor(
  assetWriterInput: v,
  sourcePixelBufferAttributes: [
    kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA, kCVPixelBufferWidthKey as String: W,
    kCVPixelBufferHeightKey as String: H,
  ])
let asset = AVURLAsset(url: wav)
let tr = asset.tracks(withMediaType: .audio)[0]
let rd = try! AVAssetReader(asset: asset)
let ro = AVAssetReaderTrackOutput(
  track: tr,
  outputSettings: [
    AVFormatIDKey: kAudioFormatLinearPCM, AVLinearPCMBitDepthKey: 16, AVLinearPCMIsFloatKey: false,
    AVLinearPCMIsBigEndianKey: false, AVLinearPCMIsNonInterleaved: false,
  ])
rd.add(ro)
let z = AVAssetWriterInput(
  mediaType: .audio,
  outputSettings: [
    AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: 48000, AVNumberOfChannelsKey: 2,
    AVEncoderBitRateKey: 192000,
  ])
z.expectsMediaDataInRealTime = false
w.add(v)
w.add(z)
w.startWriting()
w.startSession(atSourceTime: .zero)
rd.startReading()
let g = DispatchGroup()
let q1 = DispatchQueue(label: "v")
let q2 = DispatchQueue(label: "z")
var i = 0
g.enter()
v.requestMediaDataWhenReady(on: q1) {
  while v.isReadyForMoreMediaData {
    if i >= fs.count {
      v.markAsFinished()
      g.leave()
      return
    }
    autoreleasepool {
      let im = frame(fs[i])
      var b: CVPixelBuffer?
      CVPixelBufferPoolCreatePixelBuffer(nil, ad.pixelBufferPool!, &b)
      let pb = b!
      CVPixelBufferLockBaseAddress(pb, [])
      let c = CGContext(
        data: CVPixelBufferGetBaseAddress(pb), width: W, height: H, bitsPerComponent: 8,
        bytesPerRow: CVPixelBufferGetBytesPerRow(pb), space: CGColorSpace(name: CGColorSpace.sRGB)!,
        bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue)!
      c.draw(im, in: CGRect(x: 0, y: 0, width: W, height: H))
      CVPixelBufferUnlockBaseAddress(pb, [])
      ad.append(pb, withPresentationTime: CMTime(value: CMTimeValue(i), timescale: fps))
      i += 1
    }
  }
}
g.enter()
z.requestMediaDataWhenReady(on: q2) {
  while z.isReadyForMoreMediaData {
    if let s = ro.copyNextSampleBuffer() {
      z.append(s)
    } else {
      z.markAsFinished()
      g.leave()
      return
    }
  }
}
g.wait()
let s = DispatchSemaphore(value: 0)
w.finishWriting { s.signal() }
s.wait()
print(
  w.status == AVAssetWriter.Status.completed
    ? "done \(W)x\(H), \(fs.count) frames" : "ERROR \(String(describing:w.error))")
