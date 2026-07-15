import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from src.video_utils import _resolve_whisper_runtime


class WhisperRuntimeFallbackTests(unittest.TestCase):
    def test_auto_gpu_falls_back_to_cpu_when_cuda_is_unavailable(self):
        class FakeTorch:
            class cuda:
                @staticmethod
                def is_available():
                    return False

        device, compute_type, fallback_used = _resolve_whisper_runtime(
            "auto", "auto", FakeTorch
        )

        self.assertEqual(device, "cpu")
        self.assertEqual(compute_type, "int8")
        self.assertTrue(fallback_used)


if __name__ == "__main__":
    unittest.main()
