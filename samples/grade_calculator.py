# Demo file for Decode. It has a few planted bugs.
# Press ▶ Run with Explain (top-right, or Ctrl+Alt+R), fix the error Decode explains, then run again.

grades = {"Maya": [92, 88, 79], "Leo": [65, 74, 81], "Ana": [100, 95, 98]}


def average(scores):
    total = 0
    for s in scores:
        total = total + s
    return round(total / len(scores), 1)


def letter(avg):
    if avg >= 90:
        return "A"
    elif avg >= 80:
        return "B"
    elif avg >= 70:
        return "C"
    return "D"


for name in grades:
    avg = average(grades[name])
    # Bug 1: mixing text and a number
    print(name + " has an average of " + avg + " (" + letter(avg) + ")")

# Bug 2: the key has a different capital letter
print("Leo's first grade was", grades["leo"][0])

# Bug 3: there are only 3 grades (positions 0, 1, 2)
print("Ana's last grade was", grades["Ana"][3])
