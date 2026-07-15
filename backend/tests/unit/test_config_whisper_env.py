import importlib
import os
import sys
from pathlib import Path
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

import src.config as config_module


class WhisperConfigTests(unittest.TestCase):
    def setUp(self):
        self.original_env = os.environ.copy()

    def tearDown(self):
        os.environ.clear()
        os.environ.update(self.original_env)
        importlib.reload(config_module)

    def test_whisper_model_uses_model_size_env_when_model_missing(self):
        os.environ.pop("WHISPER_MODEL", None)
        os.environ["WHISPER_MODEL_SIZE"] = "medium"

        reloaded = importlib.reload(config_module)
        self.assertEqual(reloaded.Config().whisper_model, "medium")

    def test_whisper_device_and_compute_type_are_configurable(self):
        os.environ["WHISPER_DEVICE"] = "cuda"
        os.environ["WHISPER_COMPUTE_TYPE"] = "float16"

        reloaded = importlib.reload(config_module)
        cfg = reloaded.Config()
        self.assertEqual(cfg.whisper_device, "cuda")
        self.assertEqual(cfg.whisper_compute_type, "float16")


if __name__ == "__main__":
    unittest.main()
