package main

import (
	"crypto/rand"
	"crypto/subtle"
	"database/sql"
	"errors"
	"io"
	"os"
	"path/filepath"
	"strings"
	"unicode/utf8"
)

func validPassword(value string) bool {
	return utf8.ValidString(value) && utf8.RuneCountInString(value) >= 12 && len(value) <= 512
}

// A console reset requires access to the API container. UI changes must prove the current password.
func changePassword(db *sql.DB, email, current, replacement string, console bool) error {
	if !validPassword(replacement) {
		return errors.New("invalid password length")
	}
	tx, err := db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var id, salt string
	var digest []byte
	err = tx.QueryRow("select id,salt,digest from lt_users where email=$1 for update", strings.ToLower(strings.TrimSpace(email))).Scan(&id, &salt, &digest)
	if err != nil {
		return err
	}
	if !console && (subtle.ConstantTimeCompare(password(current, salt), digest) != 1 || current == replacement) {
		return errors.New("invalid password")
	}
	salt = rand.Text()
	if _, err = tx.Exec("update lt_users set salt=$2,digest=$3 where id=$1", id, salt, password(replacement, salt)); err != nil {
		return err
	}
	if _, err = tx.Exec("delete from lt_sessions where member=$1", id); err != nil {
		return err
	}
	return tx.Commit()
}
func maintenance(db *sql.DB, args []string) error {
	if os.Getenv("DEMO_ONLY") == "1" {
		return errors.New("read-only mode")
	}
	if len(args) == 2 && args[0] == "reset-password" {
		raw, err := io.ReadAll(io.LimitReader(os.Stdin, 516))
		if err != nil {
			return err
		}
		next := strings.TrimSuffix(strings.TrimSuffix(string(raw), "\n"), "\r")
		if strings.ContainsAny(next, "\r\n") {
			return errors.New("expected one password on stdin")
		}
		return changePassword(db, args[1], "", next, true)
	}
	if len(args) == 1 && args[0] == "restore-key" && os.Getenv("KEY_DIR") != "" {
		raw, err := io.ReadAll(io.LimitReader(os.Stdin, 33))
		if err != nil || len(raw) != 32 {
			return errors.New("invalid key format")
		}
		file, err := os.OpenFile(filepath.Join(os.Getenv("KEY_DIR"), "master"), os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
		if err != nil {
			return err
		}
		if _, err = file.Write(raw); err != nil {
			file.Close()
			return err
		}
		return file.Close()
	}
	return errors.New("expected reset-password EMAIL or restore-key")
}
