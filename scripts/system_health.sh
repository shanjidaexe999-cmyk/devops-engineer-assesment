#!/usr/bin/env bash

set -euo pipefail

# Default warning thresholds
DISK_THRESHOLD=80
CPU_THRESHOLD=90
MEM_THRESHOLD=85

JSON_OUTPUT=false
LOG_FILE="health_log.txt"
MAX_LOG_SIZE=1048576

STATUS=0
WARNINGS=()

show_help() {
    echo "Usage: $0 [OPTIONS]"
    echo ""
    echo "Options:"
    echo "  --disk N    Disk warning threshold (default: 80)"
    echo "  --cpu N     CPU warning threshold (default: 90)"
    echo "  --mem N     Memory warning threshold (default: 85)"
    echo "  --json      Output JSON format"
    echo "  --help      Show this help message"
}

while [[ $# -gt 0 ]]; do
    case "$1" in
        --disk|--cpu|--mem)
            [[ $# -ge 2 && "$2" =~ ^[0-9]+$ ]] || {
                echo "Error: $1 requires a number."
                exit 2
            }

            (( "$2" >= 1 && "$2" <= 100 )) || {
                echo "Error: Threshold must be between 1 and 100."
                exit 2
            }

            case "$1" in
                --disk) DISK_THRESHOLD="$2" ;;
                --cpu) CPU_THRESHOLD="$2" ;;
                --mem) MEM_THRESHOLD="$2" ;;
            esac
            shift 2
            ;;
        --json)
            JSON_OUTPUT=true
            shift
            ;;
        --help)
            show_help
            exit 0
            ;;
        *)
            echo "Unknown option: $1"
            show_help
            exit 2
            ;;
    esac
done

check_status() {
    local value="$1"
    local threshold="$2"
    local label="$3"

    if (( value >= threshold + 10 )); then
        STATUS=2
        WARNINGS+=("CRITICAL: $label usage is ${value}%")
    elif (( value >= threshold )); then
        if (( STATUS < 1 )); then
            STATUS=1
        fi
        WARNINGS+=("WARNING: $label usage is ${value}%")
    fi
}

# CPU usage from /proc/stat
read -r _ user nice system idle iowait irq softirq steal _ < /proc/stat
IDLE1=$((idle + iowait))
TOTAL1=$((user + nice + system + idle + iowait + irq + softirq + steal))

sleep 1

read -r _ user nice system idle iowait irq softirq steal _ < /proc/stat
IDLE2=$((idle + iowait))
TOTAL2=$((user + nice + system + idle + iowait + irq + softirq + steal))

CPU_USAGE=$(( (100 * ((TOTAL2 - TOTAL1) - (IDLE2 - IDLE1))) / (TOTAL2 - TOTAL1) ))

# Memory usage
MEM_TOTAL=$(awk '/MemTotal/ {print $2}' /proc/meminfo)
MEM_AVAILABLE=$(awk '/MemAvailable/ {print $2}' /proc/meminfo)
MEM_USAGE=$(( (100 * (MEM_TOTAL - MEM_AVAILABLE)) / MEM_TOTAL ))

# Load average
LOAD_AVERAGE=$(awk '{print $1 " " $2 " " $3}' /proc/loadavg)

# Disk usage for mounted filesystems
DISK_REPORT=$(df -PT -x tmpfs -x devtmpfs -x overlay -x iso9660 -x rootfs | awk 'NR > 1 {
    gsub(/%/, "", $6)
    print $6 "|" $7
}')

while IFS='|' read -r usage mountpoint; do
    [[ -n "$usage" ]] || continue
    check_status "$usage" "$DISK_THRESHOLD" "Disk ($mountpoint)"
done <<< "$DISK_REPORT"

check_status "$CPU_USAGE" "$CPU_THRESHOLD" "CPU"
check_status "$MEM_USAGE" "$MEM_THRESHOLD" "Memory"

# Top 5 memory-consuming processes
TOP_PROCESSES=$(ps -eo pid,comm,%mem --sort=-%mem | head -n 6)

TIMESTAMP=$(date '+%Y-%m-%d %H:%M:%S')

# Basic log rotation
if [[ -f "$LOG_FILE" ]] && (( $(stat -c%s "$LOG_FILE") >= MAX_LOG_SIZE )); then
    mv -f "$LOG_FILE" "${LOG_FILE}.1"
fi

# Build report
REPORT="Timestamp: $TIMESTAMP
CPU Usage: ${CPU_USAGE}%
Memory Usage: ${MEM_USAGE}%
Load Average: $LOAD_AVERAGE

Disk Usage:
$DISK_REPORT

Top 5 Memory Processes:
$TOP_PROCESSES"

if (( ${#WARNINGS[@]} > 0 )); then
    REPORT+=$'\n\n'
    REPORT+=$(printf '%s\n' "${WARNINGS[@]}")
else
    REPORT+=$'\n\nSystem status: HEALTHY'
fi

if [[ "$JSON_OUTPUT" == true ]]; then
    printf '{\n'
    printf '  "timestamp": "%s",\n' "$TIMESTAMP"
    printf '  "cpu_percent": %s,\n' "$CPU_USAGE"
    printf '  "memory_percent": %s,\n' "$MEM_USAGE"
    printf '  "load_average": "%s",\n' "$LOAD_AVERAGE"
    printf '  "status": "%s",\n' "$(
        if (( STATUS == 2 )); then echo CRITICAL
        elif (( STATUS == 1 )); then echo WARNING
        else echo HEALTHY
        fi
    )"
    printf '  "disk_usage": [\n'

    FIRST=true
    while IFS='|' read -r usage mountpoint; do
        [[ -n "$usage" ]] || continue
        escaped_mount=$(printf '%s' "$mountpoint" | sed 's/\\/\\\\/g; s/"/\\"/g')
        [[ "$FIRST" == true ]] || printf ',\n'
        printf '    {"mountpoint": "%s", "usage_percent": %s}' "$escaped_mount" "$usage"
        FIRST=false
    done <<< "$DISK_REPORT"

    printf '\n  ]\n}\n'
else
    printf '%s\n' "$REPORT"
fi

# Always append timestamped report to log
printf '%s\n\n' "$REPORT" >> "$LOG_FILE"

exit "$STATUS"
