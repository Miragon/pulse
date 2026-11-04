#!/usr/bin/env bash
# Writes the Homebrew formula of the Pulse CLI (Miragon/homebrew-tap, Formula/pulse-cli.rb) to
# stdout: the .tar.xz archives of the standalone executables of one Pulse release for Apple
# silicon and Linux, no dependencies, checksums from that release's pulse-cli-SHA256SUMS. It
# installs the executable pulse-cli of the archive, links the command pulse to it and puts the
# archive's licences into the formula's prefix (scripts/pack-binary.sh packs them; Homebrew
# installs a LICENSE there on its own). An archive of a release before 0.28.0 holds no licences:
# publish such a release with the script of its own tag.
#
# An Intel Mac gets no executable (scripts/exe/sea.ts, owner decision 2026-12-09): on macOS the
# formula takes the arm64 archive and asks for arm64, so Homebrew refuses the install on an Intel
# Mac before it downloads anything ("The arm64 architecture is required for this software.").
# The archive is the formula's url, which Linux replaces per architecture: Homebrew's style takes
# no url right inside on_macos, and an Intel Mac without one would fail to load the formula.
#
#   gh release download v0.22.0 --repo Miragon/pulse --pattern pulse-cli-SHA256SUMS
#   apps/cli/scripts/homebrew-formula.sh 0.22.0 pulse-cli-SHA256SUMS > pulse-cli.rb
set -euo pipefail

if [ "$#" -ne 2 ]; then
  echo "usage: $0 <version> <pulse-cli-SHA256SUMS file>" >&2
  exit 2
fi

version="$1"
checksums="$2"
base="https://github.com/Miragon/pulse/releases/download/v${version}"

checksum() {
  local sum
  sum="$(awk -v file="$1" '$2 == file || $2 == "*" file { print $1 }' "$checksums")"
  if [ -z "$sum" ]; then
    echo "$checksums has no checksum of $1" >&2
    exit 1
  fi
  echo "$sum"
}

# Each checksum before the heredoc: a failed command substitution inside one does not stop the
# script, and the formula would carry an empty sha256.
macos_arm64="$(checksum pulse-cli-macos-arm64.tar.xz)"
linux_arm64="$(checksum pulse-cli-linux-arm64.tar.xz)"
linux_x64="$(checksum pulse-cli-linux-x64.tar.xz)"

cat <<EOF
class PulseCli < Formula
  desc "AI-first CLI for the Camunda 7 REST API (Operaton, CIB seven, Camunda 7)"
  homepage "https://miragon.github.io/pulse/cli/"
  url "${base}/pulse-cli-macos-arm64.tar.xz"
  sha256 "${macos_arm64}"
  license "MIT"

  on_macos do
    depends_on arch: :arm64
  end

  on_linux do
    on_arm do
      url "${base}/pulse-cli-linux-arm64.tar.xz"
      sha256 "${linux_arm64}"
    end
    on_intel do
      url "${base}/pulse-cli-linux-x64.tar.xz"
      sha256 "${linux_x64}"
    end
  end

  def install
    bin.install "pulse-cli"
    bin.install_symlink bin/"pulse-cli" => "pulse"
    prefix.install "NODE_LICENSE", "THIRD_PARTY_LICENSES.txt"
    generate_completions_from_executable(bin/"pulse", "completion")
  end

  test do
    assert_equal version.to_s, shell_output("#{bin}/pulse --version").strip
    assert_equal version.to_s, shell_output("#{bin}/pulse-cli --version").strip
  end
end
EOF
