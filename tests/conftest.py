"""Shared fixtures."""

import pytest


@pytest.fixture(autouse=True, scope="session")
def mock_bluetooth_adapters():
    """Replace a fixture of the test plugin that depends on Bluetooth packages."""
