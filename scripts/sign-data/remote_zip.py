"""Read single files out of large remote zip archives using HTTP range requests.

Only the zip's central directory and the requested members are downloaded, so we can
pick individual videos out of the multi-gigabyte INCLUDE archives on Zenodo.
"""

from __future__ import annotations

import io
import urllib.request
import zipfile

BLOCK_SIZE = 256 * 1024
USER_AGENT = "isl-avatar-sign-data/0.1"


class HttpRangeFile(io.RawIOBase):
    """A read-only, seekable file backed by HTTP range requests, with a small block cache."""

    def __init__(self, url: str) -> None:
        self.url = url
        self.position = 0
        self.blocks: dict[int, bytes] = {}
        self.size = self._fetch_size()

    def _request(self, start: int, end: int) -> bytes:
        request = urllib.request.Request(
            self.url,
            headers={"Range": f"bytes={start}-{end}", "User-Agent": USER_AGENT},
        )
        with urllib.request.urlopen(request, timeout=60) as response:
            if response.status != 206:
                raise OSError(f"Server ignored the range request for {self.url}")
            return response.read()

    def _fetch_size(self) -> int:
        request = urllib.request.Request(
            self.url, headers={"Range": "bytes=0-0", "User-Agent": USER_AGENT}
        )
        with urllib.request.urlopen(request, timeout=60) as response:
            content_range = response.headers.get("Content-Range", "")
            return int(content_range.rsplit("/", 1)[1])

    def readable(self) -> bool:
        return True

    def seekable(self) -> bool:
        return True

    def tell(self) -> int:
        return self.position

    def seek(self, offset: int, whence: int = io.SEEK_SET) -> int:
        if whence == io.SEEK_SET:
            self.position = offset
        elif whence == io.SEEK_CUR:
            self.position += offset
        else:
            self.position = self.size + offset
        return self.position

    def _block(self, index: int) -> bytes:
        if index not in self.blocks:
            start = index * BLOCK_SIZE
            end = min(start + BLOCK_SIZE, self.size) - 1
            if len(self.blocks) > 64:
                self.blocks.clear()
            self.blocks[index] = self._request(start, end)
        return self.blocks[index]

    def read(self, size: int = -1) -> bytes:
        if size < 0:
            size = self.size - self.position
        size = max(0, min(size, self.size - self.position))
        # Large reads (whole videos) skip the cache and go out as one request.
        if size > 4 * BLOCK_SIZE:
            data = self._request(self.position, self.position + size - 1)
            self.position += len(data)
            return data
        chunks = []
        remaining = size
        while remaining > 0:
            index, offset = divmod(self.position, BLOCK_SIZE)
            block = self._block(index)
            piece = block[offset : offset + remaining]
            if not piece:
                break
            chunks.append(piece)
            self.position += len(piece)
            remaining -= len(piece)
        return b"".join(chunks)

    def readinto(self, buffer) -> int:  # type: ignore[override]
        data = self.read(len(buffer))
        buffer[: len(data)] = data
        return len(data)


def open_remote_zip(url: str) -> zipfile.ZipFile:
    return zipfile.ZipFile(io.BufferedReader(HttpRangeFile(url), buffer_size=BLOCK_SIZE))
