"""Generate an Argon2id hash without putting the password on the command line."""

from getpass import getpass

from argon2 import PasswordHasher

if __name__ == "__main__":
    value = getpass("Mot de passe (12 à 256 caractères) : ")
    if not 12 <= len(value) <= 256 or getpass("Confirmation : ") != value:
        raise SystemExit("Longueur ou confirmation incorrecte.")
    print("'" + PasswordHasher().hash(value) + "'")
