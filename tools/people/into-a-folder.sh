# What `put-up.sh` runs on the other machine: into-a-folder <folder> <commit> <KB>, with the files as a tar archive on
# its input. It writes in <folder> and nowhere else, and never over anything. `.put-up` lists what it has made.
set -euo pipefail
export LC_ALL=C PATH=/usr/bin:/bin:/usr/sbin:/sbin
folder=$1 commit=$2 kb=$3 list=$1/.put-up new=$1/.coming-$2
stop() { echo "Nothing was changed on this machine: $1" >&2; exit 1; }
[ "$(id -u)" != 0 ] || stop "this is root. Come as somebody who may write in $folder and nowhere else."
up=$folder
while [ "$up" != / ]; do
  [ ! -L "$up" ] || stop "$up is a link to another place. Name the folder itself."
  for file in "$up"/[Cc]addyfile* "$up"/[Cc]addy.json; do
    [ ! -e "$file" ] && [ ! -L "$file" ] || stop "$file belongs to Caddy, and this is no place for the server."
  done
  up=$(dirname "$up")
done
[ -d "$(dirname "$folder")" ] || stop "there is no $(dirname "$folder"). Whoever looks after this machine has to make it."
if [ -e "$folder" ]; then
  [ -d "$folder" ] || stop "$folder is no folder."
  [ ! -L "$list" ] || stop "$list is a link."
  for file in "$folder"/* "$folder"/.[!.]* "$folder"/..?*; do
    [ -e "$file" ] || [ -L "$file" ] || continue
    [ "$file" != "$list" ] || continue
    [ -f "$list" ] && grep -qxF -- "${file##*/}" "$list" || stop "$file is there, and put-up.sh did not make it."
  done
  [ ! -e "$folder/$commit" ] || stop "$folder/$commit is there already."
  [ ! -e "$new" ] || stop "$new is left from a time when the line broke. Look at it and take it away."
fi
free=$(df -Pk "$(dirname "$folder")" | awk "NR == 2 { print \$4 }")
[ "$free" -gt $((kb + 2097152)) ] || stop "its disk would have less than 2 GB left."
umask 022
[ -d "$folder" ] || mkdir "$folder"
printf "%s\n" ".coming-$commit" "$commit" >> "$list"
mkdir "$new"
# Only this folder, which was made just now, goes away again if something fails.
trap "rm -rf -- \"$new\"" EXIT
tar -C "$new" -xf -
(cd "$new" && { sha256sum -c sums || shasum -a 256 -c sums; } >/dev/null 2>&1) || { echo "The files came damaged. $folder has nothing new in it." >&2; exit 1; }
mv "$new" "$folder/$commit"
trap - EXIT
echo "It is in $folder/$commit. Nothing was started, and nothing else was changed."
