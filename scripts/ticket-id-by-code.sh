#!/bin/sh
# Prints the ID of the ticket that has the given code. Run from the repository root,
# with the project up. Nothing is written: the database session is read-only.
#
# Exit status:
#   0  found: the ID is the only output
#   1  no ticket has the code, or the query failed
#   2  wrong usage: exactly one code of 8 characters is required
set -u
LC_ALL=C # keeps the letter ranges below from matching lower case

usage() {
  echo 'usage: scripts/ticket-id-by-code.sh <code of 8 characters>' >&2
  exit 2
}

[ "$#" -eq 1 ] || usage
case $1 in
  *[!A-HJ-NP-Z2-9]*) usage ;;
  ????????) ;;
  *) usage ;;
esac

# The code reaches SQL only as a psql variable, quoted by psql itself.
if ! id=$(
  printf '%s\n' \
    'SET default_transaction_read_only = on;' \
    "SELECT id FROM tickets WHERE code = :'code';" |
    docker compose exec -T db psql -U catraca -d catraca -At -q -v ON_ERROR_STOP=1 -v "code=$1" -f -
); then
  echo 'ticket-id-by-code: the query failed' >&2
  exit 1
fi

if [ -z "$id" ]; then
  echo 'ticket-id-by-code: no ticket has this code' >&2
  exit 1
fi
printf '%s\n' "$id"
